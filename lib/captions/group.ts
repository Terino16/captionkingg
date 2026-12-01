import type { CaptionLine, Word } from "../timeline/schema";

export const PAUSE_BREAK_MS = 350;
export const MAX_LINE_DURATION_MS = 2500;
export const TINY_LINE_MS = 250;

const SENTENCE_ENDINGS = new Set([".", "?", "!", "।", "。"]);

export type GroupLayout = {
  maxWordsPerLine: number;
  maxCharsPerLine: number;
  maxLines: number;
};

export type GroupOptions = {
  lineIdAt?: (index: number) => string;
};

function endsSentence(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const characters = Array.from(trimmed);
  const last = characters[characters.length - 1];
  return last !== undefined && SENTENCE_ENDINGS.has(last);
}

function lineCharacterCount(words: readonly Word[]): number {
  if (words.length === 0) {
    return 0;
  }
  const letters = words.reduce((sum, word) => sum + word.text.length, 0);
  return letters + words.length - 1;
}

function lineDurationMs(words: readonly Word[]): number {
  const first = words[0];
  const last = words[words.length - 1];
  if (!first || !last) {
    return 0;
  }
  return last.endMs - first.startMs;
}

function shouldStartNewLine(
  line: readonly Word[],
  next: Word,
  layout: GroupLayout,
): boolean {
  const previous = line[line.length - 1];
  const first = line[0];
  if (!previous || !first) {
    return false;
  }
  if (next.startMs - previous.endMs > PAUSE_BREAK_MS) {
    return true;
  }
  if (line.length >= 1 && endsSentence(previous.text)) {
    return true;
  }
  if (line.length + 1 > layout.maxWordsPerLine) {
    return true;
  }
  if (lineCharacterCount(line) + 1 + next.text.length > layout.maxCharsPerLine) {
    return true;
  }
  if (next.endMs - first.startMs > MAX_LINE_DURATION_MS) {
    return true;
  }
  return false;
}

function canCombine(words: readonly Word[], layout: GroupLayout): boolean {
  if (words.length === 0) {
    return true;
  }
  if (words.length > layout.maxWordsPerLine) {
    return false;
  }
  if (lineCharacterCount(words) > layout.maxCharsPerLine) {
    return false;
  }
  if (words.length > 1 && lineDurationMs(words) > MAX_LINE_DURATION_MS) {
    return false;
  }
  return true;
}

function isTinyLine(words: readonly Word[]): boolean {
  return words.length === 1 && lineDurationMs(words) < TINY_LINE_MS;
}

function mergeTinyLines(buckets: Word[][], layout: GroupLayout): Word[][] {
  let lines = buckets.map((bucket) => [...bucket]);
  let changed = true;
  while (changed) {
    changed = false;
    const next: Word[][] = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line) {
        continue;
      }
      if (!isTinyLine(line)) {
        next.push(line);
        continue;
      }
      const previous = next[next.length - 1];
      if (previous && canCombine([...previous, ...line], layout)) {
        previous.push(...line);
        changed = true;
        continue;
      }
      const following = lines[index + 1];
      if (following && canCombine([...line, ...following], layout)) {
        lines[index + 1] = [...line, ...following];
        changed = true;
        continue;
      }
      next.push(line);
    }
    lines = next;
  }
  return lines;
}

function toLine(words: readonly Word[], id: string): CaptionLine {
  const first = words[0];
  const last = words[words.length - 1];
  if (!first || !last) {
    throw new Error("Cannot build a caption line with no words");
  }
  return {
    id,
    wordIds: words.map((word) => word.id),
    startMs: first.startMs,
    endMs: last.endMs,
  };
}

export function groupWords(
  words: readonly Word[],
  layout: GroupLayout,
  options?: GroupOptions,
): CaptionLine[] {
  if (words.length === 0) {
    return [];
  }

  const buckets: Word[][] = [];
  let current: Word[] = [];
  for (const word of words) {
    if (current.length > 0 && shouldStartNewLine(current, word, layout)) {
      buckets.push(current);
      current = [word];
      continue;
    }
    current.push(word);
  }
  if (current.length > 0) {
    buckets.push(current);
  }

  const merged = mergeTinyLines(buckets, layout);
  return merged.map((line, index) => {
    const id = options?.lineIdAt?.(index) ?? `l_${index}`;
    return toLine(line, id);
  });
}

function isCjkLanguage(language: string | undefined): boolean {
  if (!language) {
    return false;
  }
  const base = language.toLowerCase().split("-")[0];
  return base === "zh" || base === "ja";
}

function isPunctuationOnly(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && /^[\p{P}\p{S}]+$/u.test(trimmed);
}

function segmentText(text: string, language: string): string[] {
  if (typeof Intl.Segmenter !== "function") {
    return [text];
  }
  const segmenter = new Intl.Segmenter(language, { granularity: "word" });
  const parts: string[] = [];
  for (const part of segmenter.segment(text)) {
    if (part.segment.trim().length === 0) {
      continue;
    }
    const wordLike = part.isWordLike !== false;
    if (!wordLike && isPunctuationOnly(part.segment)) {
      if (parts.length > 0) {
        const last = parts[parts.length - 1];
        if (last !== undefined) {
          parts[parts.length - 1] = last + part.segment;
        }
      } else {
        parts.push(part.segment);
      }
      continue;
    }
    parts.push(part.segment);
  }
  return parts.length > 0 ? parts : [text];
}

function divideSpan(
  startMs: number,
  endMs: number,
  weights: readonly number[],
): Array<{ startMs: number; endMs: number }> {
  if (weights.length === 0) {
    return [];
  }
  if (weights.length === 1) {
    return [{ startMs, endMs }];
  }
  const duration = endMs - startMs;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = startMs;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) {
      return { startMs: cursor, endMs };
    }
    const slice =
      total === 0 ? 0 : Math.round((duration * weight) / total);
    const next = cursor + slice;
    const span = { startMs: cursor, endMs: next };
    cursor = next;
    return span;
  });
}

export function segmentCjkWords(
  words: readonly Word[],
  language: string | undefined,
): Word[] {
  if (!isCjkLanguage(language)) {
    return [...words];
  }
  const used = new Set(words.map((word) => word.id));
  const segmented: Word[] = [];
  for (const word of words) {
    const parts = segmentText(word.text, language ?? "zh");
    if (parts.length <= 1) {
      segmented.push(word);
      continue;
    }
    const spans = divideSpan(
      word.startMs,
      word.endMs,
      parts.map((part) => Math.max(1, Array.from(part).length)),
    );
    parts.forEach((text, index) => {
      const span = spans[index];
      if (!span) {
        return;
      }
      if (index === 0) {
        segmented.push({ ...word, text, startMs: span.startMs, endMs: span.endMs });
        return;
      }
      let suffix = 1;
      let id = `${word.id}_${suffix}`;
      while (used.has(id)) {
        suffix += 1;
        id = `${word.id}_${suffix}`;
      }
      used.add(id);
      segmented.push({
        ...word,
        id,
        text,
        startMs: span.startMs,
        endMs: span.endMs,
        edited: false,
      });
    });
  }
  return segmented;
}
