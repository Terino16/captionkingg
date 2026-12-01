import type { Word } from "../timeline/schema";

export type ProviderWord = {
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
};

const MIN_WORD_MS = 80;

function isPunctuationOnly(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && /^[\p{P}\p{S}]+$/u.test(trimmed);
}

function repairTiming(startMs: number, endMs: number): { startMs: number; endMs: number } {
  const start = Math.max(0, Math.round(startMs));
  let end = Math.round(endMs);
  if (end < 0) {
    end = 0;
  }
  if (end <= start) {
    end = start + MIN_WORD_MS;
  }
  return { startMs: start, endMs: end };
}

function confidenceOf(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  if (value < 0 || value > 1) {
    return undefined;
  }
  return value;
}

export function normalizeWords(providerWords: readonly ProviderWord[]): Word[] {
  const words: Word[] = [];
  for (const providerWord of providerWords) {
    const text = providerWord.text;
    if (text.trim().length === 0) {
      continue;
    }
    if (isPunctuationOnly(text)) {
      const previous = words[words.length - 1];
      if (previous) {
        previous.text += text.trim();
        continue;
      }
    }
    const timing = repairTiming(providerWord.startMs, providerWord.endMs);
    const confidence = confidenceOf(providerWord.confidence);
    words.push({
      id: `w_${words.length}`,
      text,
      startMs: timing.startMs,
      endMs: timing.endMs,
      ...(confidence === undefined ? {} : { confidence }),
      edited: false,
    });
  }
  return words.map((word, index) => ({ ...word, id: `w_${index}` }));
}
