import { measureText } from "@remotion/layout-utils";
import { graphemeLength } from "../fonts/coverage";
import { prepareLineForRender } from "../templates/resolveRoleLook";
import type { Word } from "../timeline/schema";
import type { CaptionTemplate, WordStyle } from "../timeline/template";

function widthOf(text: string, style: WordStyle, fallbackSize: number): number {
  const fontSize = style.sizePx ?? fallbackSize;
  const family = style.fontFamily ?? "sans-serif";
  try {
    const measured = measureText({
      text,
      fontFamily: family,
      fontSize,
      fontWeight: String(style.fontWeight ?? 700),
      letterSpacing: `${style.letterSpacingPx ?? 0}px`,
    });
    if (measured.width > 0) {
      return measured.width;
    }
  } catch {
    // Fall through to a grapheme estimate when a font is not measurable here.
  }
  return graphemeLength(text) * fontSize * 0.62;
}

export type LayoutIssue = {
  wordId: string;
  reason: string;
};

export function layoutIssuesForPage(
  words: readonly Word[],
  template: CaptionTemplate,
): LayoutIssue[] {
  const prepared = prepareLineForRender(words, template);
  const safe = (template.layout.maxWidthPct / 100) * 1080;
  const issues: LayoutIssue[] = [];
  let rowWidth = 0;
  let rows = 1;
  let rowLimit = safe;
  const flushRow = () => {
    if (rowWidth <= 0) {
      return;
    }
    const fitted = rowWidth > rowLimit ? rowLimit : rowWidth;
    if (fitted > safe + 1) {
      issues.push({ wordId: "row", reason: "overflows the safe area" });
    }
    rowWidth = 0;
    rowLimit = safe;
  };
  for (const word of prepared.words) {
    const style =
      (word.style ? prepared.template.wordStyles?.[word.style] : undefined) ?? {
        fontFamily: template.font.family,
        fontWeight: template.font.weight,
        sizePx: template.font.sizePx,
      };
    const width = widthOf(word.text, style, template.font.sizePx);
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(style.sizePx ?? template.font.sizePx)) {
      issues.push({ wordId: word.id, reason: "invalid size" });
    }
    if ((style.sizePx ?? template.font.sizePx) < 0) {
      issues.push({ wordId: word.id, reason: "negative size" });
    }
    const nextLimit = style.fitMaxWidthPx ? Math.min(style.fitMaxWidthPx, safe) : safe;
    const scale = width > nextLimit ? nextLimit / width : 1;
    if (rowWidth > 0 && (word.style ? nextLimit !== rowLimit : false)) {
      flushRow();
      rows += 1;
    }
    rowLimit = nextLimit;
    rowWidth += width + template.font.sizePx * 0.28;
    if (word.style && style.sizePx && style.sizePx <= template.font.sizePx && scale <= 1) {
      const fill = style.fill;
      const baseFill = template.fill;
      const differentColor =
        fill?.type === "solid" &&
        (baseFill.type !== "solid" || fill.color.toLowerCase() !== baseFill.color.toLowerCase());
      const larger = (style.sizePx ?? 0) > template.font.sizePx;
      if (template.looks && !differentColor && !larger && scale === 1) {
        issues.push({ wordId: word.id, reason: "styled word is not visually distinct" });
      }
    }
    if (rows > template.layout.maxLines) {
      issues.push({ wordId: word.id, reason: "exceeds max lines" });
    }
  }
  flushRow();
  return issues;
}
