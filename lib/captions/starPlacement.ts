import type { StarMark } from "../timeline/template";

export type PlacedStar = {
  wordId: string;
  xPct: number;
  yPct: number;
  sizePx: number;
  rotateDeg: number;
  variant: number;
  color?: string;
};

type Point = { xPct: number; yPct: number };

const ABOVE: readonly Point[] = [
  { xPct: 12, yPct: -12 },
  { xPct: 50, yPct: -20 },
  { xPct: 88, yPct: -10 },
];

const BELOW: readonly Point[] = [
  { xPct: 16, yPct: 112 },
  { xPct: 52, yPct: 122 },
  { xPct: 86, yPct: 110 },
];

const START_SIDE: readonly Point[] = [
  { xPct: -16, yPct: 22 },
  { xPct: -18, yPct: 68 },
];

const END_SIDE: readonly Point[] = [
  { xPct: 116, yPct: 24 },
  { xPct: 118, yPct: 72 },
];

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unitRandom(seed: string): number {
  return hashSeed(seed) / 4294967296;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampDeg(value: number): number {
  return Math.max(-180, Math.min(180, round1(value)));
}

function slotsFor(wordIndex: number, wordCount: number): readonly Point[] {
  const slots: Point[] = [...ABOVE, ...BELOW];
  if (wordIndex === 0) {
    slots.push(...START_SIDE);
  }
  if (wordIndex === wordCount - 1) {
    slots.push(...END_SIDE);
  }
  return slots;
}

function keepOffLetters(xPct: number, yPct: number): Point {
  const x = Math.max(-30, Math.min(130, xPct));
  let y = Math.max(-30, Math.min(130, yPct));
  const overLetters = y > -2 && y < 102 && x > -2 && x < 102;
  if (overLetters) {
    y = y < 50 ? -8 : 108;
  }
  return { xPct: round1(x), yPct: round1(y) };
}

/**
 * Puts each star just outside a word. The spot comes from the word id,
 * so the same word keeps its stars and a different word gets another spot.
 * Side slots are only used on the first and last word, so a star does not
 * sit on the letters of the neighbor.
 */
export function placeStarsForWords(
  words: readonly { id: string }[],
  stars: readonly StarMark[],
): PlacedStar[] {
  if (words.length === 0 || stars.length === 0) {
    return [];
  }
  const used = new Map<string, Set<number>>();
  return stars.map((star, index) => {
    const wordIndex = index % words.length;
    const word = words[wordIndex];
    if (!word) {
      throw new Error("Star placement lost its word");
    }
    const options = slotsFor(wordIndex, words.length);
    const taken = used.get(word.id) ?? new Set<number>();
    used.set(word.id, taken);
    let slotIndex = hashSeed(`${word.id}:${index}:slot`) % options.length;
    if (taken.has(slotIndex)) {
      for (let step = 1; step < options.length; step += 1) {
        const next = (slotIndex + step) % options.length;
        if (!taken.has(next)) {
          slotIndex = next;
          break;
        }
      }
    }
    taken.add(slotIndex);
    const slot = options[slotIndex];
    if (!slot) {
      throw new Error("Star placement lost its slot");
    }
    const point = keepOffLetters(
      slot.xPct + (unitRandom(`${word.id}:${index}:x`) - 0.5) * 14,
      slot.yPct + (unitRandom(`${word.id}:${index}:y`) - 0.5) * 10,
    );
    const spin = (unitRandom(`${word.id}:${index}:rot`) - 0.5) * 36;
    return {
      wordId: word.id,
      xPct: point.xPct,
      yPct: point.yPct,
      sizePx: star.sizePx,
      rotateDeg: clampDeg((star.rotateDeg ?? 0) + spin),
      variant: star.variant ?? index,
      color: star.color,
    };
  });
}
