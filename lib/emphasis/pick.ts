import { STOPWORDS } from "../captions/emphasis";
import { graphemeLength } from "../fonts/coverage";
import type { CaptionTrack, Word } from "../timeline/schema";

export type EmphasisAmount = "off" | "light" | "balanced" | "heavy";

const AMOUNT_RATIO: Record<EmphasisAmount, number> = {
  off: 0,
  light: 0.2,
  balanced: 0.4,
  heavy: 0.6,
};

const NUMBER_WORD = /^(million|millions|billion|billions|crore|crores|lakh|lakhs)$/i;
const CURRENCY = /[$€£¥₹]/;
const ATTACHED_UNIT = /\d\s*[kx]\b/i;

export type PickImportantResult = {
  importantIds: string[];
  hash: string;
  cap: number;
};

export function transcriptHash(words: readonly Pick<Word, "id" | "text">[]): string {
  const input = words.map((word) => `${word.id}:${word.text}`).join("|");
  let hash = 5381;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16);
}

export function cleanLetters(text: string): string {
  return text.replace(/[^\p{L}\p{N}]/gu, "");
}

export function isFiller(text: string): boolean {
  const cleaned = text.replace(/[^\p{L}]/gu, "").toLowerCase();
  if (cleaned.length === 0) {
    return !/\d/.test(text);
  }
  return STOPWORDS.has(cleaned);
}

export function isNumberToken(text: string): boolean {
  if (NUMBER_WORD.test(text.replace(/[^\p{L}]/gu, ""))) {
    return true;
  }
  if (CURRENCY.test(text)) {
    return true;
  }
  if (text.includes("%") || ATTACHED_UNIT.test(text) || /\d/.test(text)) {
    return true;
  }
  return false;
}

export function importantCap(amount: EmphasisAmount, nonFillerCount: number): number {
  if (amount === "off" || nonFillerCount <= 0) {
    return 0;
  }
  return Math.max(1, Math.round(nonFillerCount * AMOUNT_RATIO[amount]));
}

function wordScore(word: Word, indexInLine: number, lineLength: number): number {
  const letters = Array.from(word.text.replace(/[^\p{L}]/gu, ""));
  let score = Math.min(letters.length, 14) * 2;
  if (!/(ing|ly|ed)$/i.test(word.text)) {
    score += 3;
  }
  if (indexInLine > 0 && /^\p{Lu}/u.test(word.text)) {
    score += 4;
  }
  const positionRatio = lineLength > 1 ? indexInLine / (lineLength - 1) : 1;
  score += positionRatio * 8;
  return score;
}

function lineWords(
  lineIds: readonly string[],
  wordsById: Map<string, Word>,
): Word[] {
  return lineIds.flatMap((id) => {
    const word = wordsById.get(id);
    return word ? [word] : [];
  });
}

function touchesImportant(words: readonly Word[], index: number, chosen: ReadonlySet<string>): boolean {
  const previous = words[index - 1];
  const next = words[index + 1];
  return (
    (previous !== undefined && chosen.has(previous.id)) ||
    (next !== undefined && chosen.has(next.id))
  );
}

export function pickImportant(
  track: Pick<CaptionTrack, "words" | "lines">,
  amount: EmphasisAmount,
): PickImportantResult {
  const hash = transcriptHash(track.words);
  const wordsById = new Map(track.words.map((word) => [word.id, word]));
  const nonFillerCount = track.words.filter((word) => !isFiller(word.text)).length;
  const cap = importantCap(amount, nonFillerCount);
  if (cap === 0) {
    return { importantIds: [], hash, cap };
  }

  const chosen = new Set<string>();
  for (const word of track.words) {
    if (isNumberToken(word.text)) {
      chosen.add(word.id);
    }
  }

  type Candidate = { id: string; score: number; lineIndex: number };
  const candidates: Candidate[] = [];
  track.lines.forEach((line, lineIndex) => {
    const words = lineWords(line.wordIds, wordsById);
    words.forEach((word, index) => {
      if (chosen.has(word.id) || isFiller(word.text) || graphemeLength(word.text) < 4) {
        return;
      }
      candidates.push({
        id: word.id,
        score: wordScore(word, index, words.length),
        lineIndex,
      });
    });
  });
  candidates.sort(
    (left, right) => right.score - left.score || left.id.localeCompare(right.id),
  );

  for (const candidate of candidates) {
    if (chosen.size >= cap) {
      break;
    }
    const line = track.lines[candidate.lineIndex];
    if (!line) {
      continue;
    }
    const words = lineWords(line.wordIds, wordsById);
    const index = words.findIndex((word) => word.id === candidate.id);
    if (index < 0 || touchesImportant(words, index, chosen)) {
      continue;
    }
    chosen.add(candidate.id);
  }

  if (chosen.size === 0) {
    const fallback = track.words
      .filter((word) => !isFiller(word.text))
      .sort(
        (left, right) =>
          graphemeLength(right.text) - graphemeLength(left.text) ||
          left.id.localeCompare(right.id),
      )[0];
    if (fallback) {
      chosen.add(fallback.id);
    }
  }

  return {
    importantIds: track.words.filter((word) => chosen.has(word.id)).map((word) => word.id),
    hash,
    cap,
  };
}

export function validateImportantIds(
  ids: readonly string[],
  words: readonly Word[],
  cap: number,
): { ok: true; ids: string[] } | { ok: false; reason: string } {
  const wordsById = new Map(words.map((word) => [word.id, word]));
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      return { ok: false, reason: "duplicate id" };
    }
    seen.add(id);
    const word = wordsById.get(id);
    if (!word) {
      return { ok: false, reason: "unknown id" };
    }
    if (isFiller(word.text)) {
      return { ok: false, reason: "filler word" };
    }
  }
  if (ids.length > cap) {
    return { ok: false, reason: "above cap" };
  }
  return { ok: true, ids: [...ids] };
}

export function applyImportantIds(
  words: readonly Word[],
  importantIds: readonly string[],
  options: { preserveUser: boolean; onlyWordIds?: ReadonlySet<string> },
): Word[] {
  const picked = new Set(importantIds);
  return words.map((word) => {
    if (options.onlyWordIds && !options.onlyWordIds.has(word.id)) {
      return word;
    }
    if (options.preserveUser && word.importantBy === "user") {
      return word;
    }
    if (picked.has(word.id)) {
      return { ...word, important: true, importantBy: "auto" as const };
    }
    if (!word.important && word.importantBy === undefined) {
      return word;
    }
    const next = { ...word, important: false };
    delete next.importantBy;
    return next;
  });
}

export function changedPageWordIds(
  before: Pick<CaptionTrack, "words" | "lines">,
  after: Pick<CaptionTrack, "words" | "lines">,
): Set<string> | null {
  const beforeText = new Map(before.words.map((word) => [word.id, word.text]));
  const afterIds = new Set(after.words.map((word) => word.id));
  const changed = new Set<string>();
  for (const word of after.words) {
    if (beforeText.get(word.id) !== word.text) {
      changed.add(word.id);
    }
  }
  for (const word of before.words) {
    if (!afterIds.has(word.id)) {
      changed.add(word.id);
    }
  }
  if (changed.size === 0) {
    const beforeLines = before.lines.map((line) => line.wordIds.join(",")).join("|");
    const afterLines = after.lines.map((line) => line.wordIds.join(",")).join("|");
    if (beforeLines === afterLines) {
      return null;
    }
  }
  const wordIds = new Set<string>();
  for (const line of after.lines) {
    const touched =
      line.wordIds.some((id) => changed.has(id)) ||
      !before.lines.some(
        (previous) => previous.wordIds.join(",") === line.wordIds.join(","),
      );
    if (touched) {
      for (const id of line.wordIds) {
        wordIds.add(id);
      }
    }
  }
  return wordIds;
}

export function refreshAutoImportant(
  before: CaptionTrack,
  after: CaptionTrack,
): CaptionTrack {
  const onlyWordIds = changedPageWordIds(before, after);
  if (!onlyWordIds || onlyWordIds.size === 0) {
    return after;
  }
  const amount = after.emphasis?.amount ?? before.emphasis?.amount ?? "balanced";
  const picked = pickImportant(after, amount);
  return {
    ...after,
    words: applyImportantIds(after.words, picked.importantIds, {
      preserveUser: true,
      onlyWordIds,
    }),
    emphasis: {
      source: "rules",
      hash: picked.hash,
      amount,
      at: after.emphasis?.at ?? before.emphasis?.at ?? 0,
      ...(after.emphasis?.fallbackChain
        ? { fallbackChain: after.emphasis.fallbackChain }
        : {}),
    },
  };
}
