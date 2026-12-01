import { groupWords, type GroupLayout } from "./group";
import type { CaptionLine, Word } from "../timeline/schema";

export type CaptionState = {
  words: Word[];
  lines: CaptionLine[];
};

function requireWord(words: readonly Word[], wordId: string): Word {
  const word = words.find((candidate) => candidate.id === wordId);
  if (!word) {
    throw new Error(`Unknown word "${wordId}"`);
  }
  return word;
}

function nextWordId(words: readonly Word[]): string {
  const used = new Set(words.map((word) => word.id));
  let index = words.length;
  let id = `w_${index}`;
  while (used.has(id)) {
    index += 1;
    id = `w_${index}`;
  }
  return id;
}

function lineIndexOf(lines: readonly CaptionLine[], wordId: string): number {
  return lines.findIndex((line) => line.wordIds.includes(wordId));
}

function regroupRegion(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  start: number,
  end: number,
): CaptionLine[] {
  const preserved = lines.slice(start, end + 1);
  const regionIds = new Set(preserved.flatMap((line) => line.wordIds));
  const regionWords = words.filter((word) => regionIds.has(word.id));
  const used = new Set(lines.map((line) => line.id));
  let extra = lines.length;
  const grouped = groupWords(regionWords, layout, {
    lineIdAt: (index) => {
      const existing = preserved[index]?.id;
      if (existing) {
        return existing;
      }
      let id = `l_${extra}`;
      while (used.has(id)) {
        extra += 1;
        id = `l_${extra}`;
      }
      used.add(id);
      extra += 1;
      return id;
    },
  });
  return [...lines.slice(0, start), ...grouped, ...lines.slice(end + 1)];
}

function regroupWord(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  wordId: string,
): CaptionLine[] {
  const index = lineIndexOf(lines, wordId);
  if (index < 0) {
    return [...lines];
  }
  return regroupRegion(words, lines, layout, index, index);
}

export function changeWordText(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  wordId: string,
  text: string,
): CaptionState {
  requireWord(words, wordId);
  const nextWords = words.map((word) =>
    word.id === wordId ? { ...word, text, edited: true } : word,
  );
  return {
    words: nextWords,
    lines: regroupWord(nextWords, lines, layout, wordId),
  };
}

export function deleteWord(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  wordId: string,
): CaptionState {
  requireWord(words, wordId);
  const nextWords = words.filter((word) => word.id !== wordId);
  const index = lineIndexOf(lines, wordId);
  if (index < 0) {
    return { words: nextWords, lines: [...lines] };
  }
  const line = lines[index];
  if (!line) {
    return { words: nextWords, lines: [...lines] };
  }
  const remainingIds = line.wordIds.filter((id) => id !== wordId);
  if (remainingIds.length === 0) {
    return {
      words: nextWords,
      lines: lines.filter((candidate) => candidate.id !== line.id),
    };
  }
  return {
    words: nextWords,
    lines: regroupRegion(nextWords, lines, layout, index, index),
  };
}

function shareDuration(word: Word): { first: Word; startMs: number; endMs: number } {
  const duration = word.endMs - word.startMs;
  if (duration < 2) {
    return {
      first: { ...word, edited: true },
      startMs: word.endMs,
      endMs: word.endMs + 80,
    };
  }
  const firstDuration = Math.min(
    duration - 1,
    Math.max(1, Math.floor(duration / 2)),
  );
  const splitAt = word.startMs + firstDuration;
  return {
    first: { ...word, endMs: splitAt, edited: true },
    startMs: splitAt,
    endMs: word.endMs,
  };
}

export function insertWordBetween(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  afterWordId: string,
  beforeWordId: string,
  text: string,
): CaptionState {
  const after = requireWord(words, afterWordId);
  const before = requireWord(words, beforeWordId);
  const afterIndex = words.findIndex((word) => word.id === afterWordId);
  const beforeIndex = words.findIndex((word) => word.id === beforeWordId);
  if (beforeIndex !== afterIndex + 1) {
    throw new Error("Inserted word must sit between two adjacent words");
  }

  const gap = before.startMs - after.endMs;
  let nextWords: Word[];
  let createdId: string;
  if (gap > 0) {
    createdId = nextWordId(words);
    const created: Word = {
      id: createdId,
      text,
      startMs: after.endMs,
      endMs: before.startMs,
      edited: true,
    };
    nextWords = [
      ...words.slice(0, beforeIndex),
      created,
      ...words.slice(beforeIndex),
    ];
  } else {
    const shared = shareDuration(after);
    createdId = nextWordId(words);
    const created: Word = {
      id: createdId,
      text,
      startMs: shared.startMs,
      endMs: shared.endMs,
      edited: true,
    };
    nextWords = words.map((word) => (word.id === after.id ? shared.first : word));
    const insertAt = nextWords.findIndex((word) => word.id === beforeWordId);
    nextWords = [
      ...nextWords.slice(0, insertAt),
      created,
      ...nextWords.slice(insertAt),
    ];
  }

  const afterLine = lineIndexOf(lines, afterWordId);
  const beforeLine = lineIndexOf(lines, beforeWordId);
  if (afterLine < 0 || beforeLine < 0) {
    throw new Error("Both words must already belong to caption lines");
  }
  const start = Math.min(afterLine, beforeLine);
  const end = Math.max(afterLine, beforeLine);
  const widened = lines.map((line, index) => {
    if (index !== afterLine) {
      return line;
    }
    return {
      ...line,
      wordIds: line.wordIds.flatMap((id) =>
        id === afterWordId ? [id, createdId] : [id],
      ),
    };
  });
  return {
    words: nextWords,
    lines: regroupRegion(nextWords, widened, layout, start, end),
  };
}

function splitSpan(
  startMs: number,
  endMs: number,
  leftWeight: number,
  rightWeight: number,
): number {
  const duration = endMs - startMs;
  const total = leftWeight + rightWeight;
  if (duration < 2 || total <= 0) {
    return endMs;
  }
  const raw = Math.round((duration * leftWeight) / total);
  const leftDuration = Math.min(duration - 1, Math.max(1, raw));
  return startMs + leftDuration;
}

export function splitWord(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  wordId: string,
  firstText: string,
  secondText: string,
): CaptionState {
  if (firstText.length === 0 || secondText.length === 0) {
    throw new Error("Split text cannot be empty");
  }
  const word = requireWord(words, wordId);
  const splitAt = splitSpan(
    word.startMs,
    word.endMs,
    Math.max(1, Array.from(firstText).length),
    Math.max(1, Array.from(secondText).length),
  );
  const secondId = nextWordId(words);
  const first: Word = { ...word, text: firstText, endMs: splitAt, edited: true };
  const second: Word = {
    ...word,
    id: secondId,
    text: secondText,
    startMs: splitAt,
    endMs: word.endMs,
    edited: true,
  };
  const index = words.findIndex((candidate) => candidate.id === wordId);
  const nextWords = [
    ...words.slice(0, index),
    first,
    second,
    ...words.slice(index + 1),
  ];
  const lineIndex = lineIndexOf(lines, wordId);
  if (lineIndex < 0) {
    return { words: nextWords, lines: [...lines] };
  }
  const line = lines[lineIndex];
  const widened = lines.map((candidate) => {
    if (candidate.id !== line?.id) {
      return candidate;
    }
    const wordIds = candidate.wordIds.flatMap((id) =>
      id === wordId ? [wordId, secondId] : [id],
    );
    return { ...candidate, wordIds };
  });
  return {
    words: nextWords,
    lines: regroupRegion(nextWords, widened, layout, lineIndex, lineIndex),
  };
}

function joinText(first: string, second: string): string {
  const cjk = (text: string) => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(text);
  if (cjk(first) && cjk(second)) {
    return first + second;
  }
  return `${first} ${second}`;
}

export function mergeWords(
  words: readonly Word[],
  lines: readonly CaptionLine[],
  layout: GroupLayout,
  firstWordId: string,
  secondWordId: string,
): CaptionState {
  const first = requireWord(words, firstWordId);
  const second = requireWord(words, secondWordId);
  const firstIndex = words.findIndex((word) => word.id === firstWordId);
  const secondIndex = words.findIndex((word) => word.id === secondWordId);
  if (secondIndex !== firstIndex + 1) {
    throw new Error("Only adjacent words can be merged");
  }
  const merged: Word = {
    ...first,
    text: joinText(first.text, second.text),
    startMs: first.startMs,
    endMs: second.endMs,
    edited: true,
  };
  const nextWords = [
    ...words.slice(0, firstIndex),
    merged,
    ...words.slice(secondIndex + 1),
  ];
  const firstLine = lineIndexOf(lines, firstWordId);
  const secondLine = lineIndexOf(lines, secondWordId);
  if (firstLine < 0 || secondLine < 0) {
    return { words: nextWords, lines: [...lines] };
  }
  const start = Math.min(firstLine, secondLine);
  const end = Math.max(firstLine, secondLine);
  const replaced = lines.map((line) => ({
    ...line,
    wordIds: line.wordIds.flatMap((id) => {
      if (id === secondWordId) {
        return [];
      }
      return [id];
    }),
  }));
  return {
    words: nextWords,
    lines: regroupRegion(nextWords, replaced, layout, start, end),
  };
}
