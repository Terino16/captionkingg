import {
  findFontById,
  getFontCatalog,
  type FontCatalogEntry,
} from "../fonts/catalog";
import {
  CaptionTemplate,
  type CaptionTemplate as CaptionTemplateType,
} from "../timeline/template";

export const FONT_TEMPLATE_PREFIX = "font-";

export function fontTemplateId(catalogFontId: string): string {
  return `${FONT_TEMPLATE_PREFIX}${catalogFontId}`;
}

export function catalogFontIdFromTemplateId(templateId: string): string | null {
  if (!templateId.startsWith(FONT_TEMPLATE_PREFIX)) {
    return null;
  }
  const rest = templateId.slice(FONT_TEMPLATE_PREFIX.length);
  return rest.length > 0 ? rest : null;
}

function preferredWeight(entry: FontCatalogEntry): number {
  if (Array.isArray(entry.weights)) {
    if (entry.weights.includes(700)) return 700;
    if (entry.weights.includes(800)) return 800;
    if (entry.weights.includes(600)) return 600;
    return entry.weights[entry.weights.length - 1] ?? 700;
  }
  if (entry.weights.max >= 700 && entry.weights.min <= 700) {
    return 700;
  }
  return Math.min(800, Math.max(400, entry.weights.max));
}

/**
 * Deterministically builds a clean, snappy scaleUp template for any catalog font
 * (all 100 Fontshare + all 1,848 Google Fonts) without bloating the repo with JSON files.
 */
export function buildTemplateForFont(
  entry: FontCatalogEntry,
): CaptionTemplateType {
  const isScript = entry.tags.includes("script") || entry.tags.includes("handwritten");
  const isDisplay = entry.tags.includes("display");
  const sizePx = isScript ? 86 : isDisplay ? 82 : 76;

  return CaptionTemplate.parse({
    id: fontTemplateId(entry.id),
    version: 1,
    name: entry.family,
    font: {
      family: entry.family,
      weight: preferredWeight(entry),
      sizePx,
      lineHeight: 1.12,
      letterSpacingPx: isScript ? 0 : -0.5,
      casing: "none",
    },
    layout: {
      anchor: "bottom",
      yPct: 18,
      maxWidthPct: 86,
      align: "center",
      maxWordsPerLine: 3,
      maxCharsPerLine: 22,
      maxLines: 2,
    },
    fill: { type: "solid", color: "#FFFFFF" },
    stroke: isScript ? null : { color: "#141414", widthPx: 5 },
    shadows: [{ xPx: 0, yPx: 6, blurPx: 18, color: "rgba(0, 0, 0, 0.5)" }],
    glow: null,
    background: null,
    activeWord: { mode: "none" },
    animation: {
      in: "scaleUp",
      out: "fadeShrink",
      durationMs: 140,
      spring: { damping: 200, stiffness: 520, mass: 0.7 },
      perWordStaggerMs: 0,
      unit: "word",
      fromScale: 0.86,
      opacityFrames: 2,
      originY: "center",
    },
  });
}

export function resolveFontTemplateById(
  templateId: string,
): CaptionTemplateType | null {
  const fontId = catalogFontIdFromTemplateId(templateId);
  if (!fontId) {
    return null;
  }
  const entry = findFontById(fontId);
  if (!entry) {
    return null;
  }
  return buildTemplateForFont(entry);
}

export function listAllFontTemplateEntries(): readonly {
  id: string;
  name: string;
  family: string;
  source: "fontshare" | "google";
  tags: readonly string[];
  fontId: string;
}[] {
  return getFontCatalog().map((entry) => ({
    id: fontTemplateId(entry.id),
    name: entry.family,
    family: entry.family,
    source: entry.source,
    tags: entry.tags,
    fontId: entry.id,
  }));
}
