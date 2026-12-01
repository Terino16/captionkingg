import { graphemeLength } from "../fonts/coverage";
import type { CaptionLine, Word } from "./schema";
import type { CaptionTemplate, RoleLook } from "./template";

export const LOOK_LIMITS = {
  textScale: { min: 0.6, max: 1.6, default: 1 },
  tracking: { min: -4, max: 6, default: 0 },
  lineHeightScale: { min: 0.85, max: 1.3, default: 1 },
} as const;

export type LookTweakKey = keyof typeof LOOK_LIMITS;

export function clampLookValue(key: LookTweakKey, value: number): number {
  const limit = LOOK_LIMITS[key];
  if (!Number.isFinite(value)) {
    return limit.default;
  }
  return Math.min(limit.max, Math.max(limit.min, value));
}

export function pageWidthPx(template: CaptionTemplate): number {
  return (template.layout.maxWidthPct / 100) * 1080;
}

function lookSize(look: RoleLook | undefined, fallback: number): number {
  if (!look) {
    return fallback;
  }
  if (look.sizePx !== undefined) {
    return look.sizePx;
  }
  if (look.scale !== undefined) {
    return fallback * look.scale;
  }
  return fallback;
}

export function estimateTextWidth(
  text: string,
  sizePx: number,
  letterSpacingPx: number,
): number {
  const glyphs = Math.max(1, graphemeLength(text));
  const width = glyphs * sizePx * 0.62 + Math.max(0, glyphs - 1) * letterSpacingPx;
  return Math.max(1, width);
}

function scaleThatFits(widthAtScaleOne: number, extraPx: number, limit: number): number {
  if (limit <= 0) {
    return LOOK_LIMITS.textScale.min;
  }
  const room = limit - extraPx;
  if (room <= 0) {
    return LOOK_LIMITS.textScale.min;
  }
  if (widthAtScaleOne <= 0) {
    return LOOK_LIMITS.textScale.max;
  }
  return room / widthAtScaleOne;
}

export function maxSpecialScale(
  template: CaptionTemplate,
  words: readonly Word[],
  tracking = 0,
): number {
  const base = lookSize(template.looks?.special, template.font.sizePx);
  const spacing = (template.looks?.special.letterSpacingPx ?? 0) + tracking;
  const limit = Math.min(
    template.looks?.special.fitMaxWidthPx ?? pageWidthPx(template),
    pageWidthPx(template),
  );
  const candidates = words.some((word) => word.important)
    ? words.filter((word) => word.important)
    : words;
  let fit: number = LOOK_LIMITS.textScale.max;
  for (const word of candidates) {
    const glyphs = Math.max(1, graphemeLength(word.text));
    const widthAtOne = glyphs * base * 0.62;
    const extra = Math.max(0, glyphs - 1) * spacing;
    fit = Math.min(fit, scaleThatFits(widthAtOne, extra, limit));
  }
  return Math.min(LOOK_LIMITS.textScale.max, Math.max(0.2, fit));
}

export function maxNormalScale(
  template: CaptionTemplate,
  lines: readonly CaptionLine[],
  words: readonly Word[],
  tracking = 0,
): number {
  const byId = new Map(words.map((word) => [word.id, word]));
  const size = template.font.sizePx;
  const spacing = template.font.letterSpacingPx + tracking;
  const limit = pageWidthPx(template);
  let fit: number = LOOK_LIMITS.textScale.max;
  const groups = lines.length > 0 ? lines.map((line) => line.wordIds) : [words.map((word) => word.id)];
  for (const ids of groups) {
    let widthAtOne = 0;
    let extra = 0;
    let count = 0;
    for (const id of ids) {
      const word = byId.get(id);
      if (!word) {
        continue;
      }
      const glyphs = Math.max(1, graphemeLength(word.text));
      widthAtOne += glyphs * size * 0.62;
      extra += Math.max(0, glyphs - 1) * spacing;
      if (count > 0) {
        widthAtOne += size * 0.28;
      }
      count += 1;
    }
    if (count === 0) {
      continue;
    }
    fit = Math.min(fit, scaleThatFits(widthAtOne, extra, limit));
  }
  return Math.min(LOOK_LIMITS.textScale.max, Math.max(0.2, fit));
}

export function maxTextScale(
  template: CaptionTemplate,
  lines: readonly CaptionLine[],
  words: readonly Word[],
  tracking = 0,
): number {
  return Math.min(
    maxNormalScale(template, lines, words, tracking),
    maxSpecialScale(template, words, tracking),
  );
}

/**
 * The special row is pulled upward by overlapPrevPx. That pull collides when it
 * is taller than 70% of the normal line box, because the special glyphs then
 * cover the line above. The overlap is reduced to 0 in that case.
 */
export function overlapAfterCollision(
  overlapPx: number,
  normalBoxPx: number,
): number {
  if (!Number.isFinite(overlapPx) || overlapPx <= 0) {
    return 0;
  }
  if (!Number.isFinite(normalBoxPx) || normalBoxPx <= 0) {
    return 0;
  }
  if (overlapPx > normalBoxPx * 0.7) {
    return 0;
  }
  return overlapPx;
}
