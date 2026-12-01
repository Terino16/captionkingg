import { coveringFont, fontHasItalic } from "../fonts/coverage";
import type { Word } from "../timeline/schema";
import type {
  CaptionTemplate,
  DropShadow,
  Fill,
  RoleLook,
  WordStyle,
} from "../timeline/template";

export type PreparedStyle = {
  wordId: string;
  styleId: string;
  wordStyle: WordStyle;
  alt: boolean;
};

const FALLBACK_ACCENT = "#FF2B2B";

export function specialFontFamily(template: CaptionTemplate): string {
  return (
    template.looks?.specialFont ??
    template.looks?.special.fontFamily ??
    template.font.family
  );
}

function addFamily(families: Set<string>, family: string | undefined) {
  const trimmed = family?.trim();
  if (trimmed) {
    families.add(trimmed);
  }
}

/** Every face this template can draw: base, normal, special, and word styles. */
export function templateFontFamilies(template: CaptionTemplate): string[] {
  const families = new Set<string>();
  addFamily(families, template.font.family);
  addFamily(families, template.looks?.normal.fontFamily);
  addFamily(families, template.looks?.special.fontFamily);
  addFamily(families, template.looks?.specialFont);
  if (template.wordStyles) {
    for (const style of Object.values(template.wordStyles)) {
      addFamily(families, style.fontFamily);
    }
  }
  return [...families];
}

export function isSingleFontTemplate(template: CaptionTemplate): boolean {
  return templateFontFamilies(template).length <= 1;
}

export function isDuoTemplate(template: CaptionTemplate): boolean {
  return !isSingleFontTemplate(template);
}

function fillMain(fill: Fill): string {
  if (fill.type === "solid") {
    return fill.color;
  }
  return fill.stops[0]?.color ?? "#FFFFFF";
}

/**
 * A single-font template has one ink. The special fill and the alt color
 * are leftovers from the two-font mixes (alt defaults to white), so they
 * are pulled back to the normal fill before anything paints.
 */
export function collapseSingleFontLooks(template: CaptionTemplate): CaptionTemplate {
  if (!isSingleFontTemplate(template) || !template.looks) {
    return template;
  }
  const fill = template.looks.normal.fill ?? template.fill;
  return {
    ...template,
    looks: {
      ...template.looks,
      special: {
        ...template.looks.special,
        fill,
      },
      altColor: fillMain(fill),
    },
  };
}

function solid(color: string): Fill {
  return { type: "solid", color };
}

function primaryColor(template: CaptionTemplate): string {
  if (template.activeWord.color) {
    return template.activeWord.color;
  }
  if (template.fill.type === "solid" && template.fill.color.toLowerCase() !== "#ffffff") {
    return template.fill.color;
  }
  return FALLBACK_ACCENT;
}

export function fallbackLook(
  template: CaptionTemplate,
  role: "strong" | "accent",
): RoleLook {
  if (role === "strong") {
    const weight = Math.min(900, template.font.weight + 100);
    return {
      fontFamily: template.font.family,
      fontWeight: weight,
      scale: 1.2,
      fill: solid(primaryColor(template)),
      layout: "inline",
    };
  }
  const family = template.font.family;
  return {
    fontFamily: family,
    fontWeight: template.font.weight,
    scale: 1.1,
    fill: solid(FALLBACK_ACCENT),
    layout: "inline",
    italic: fontHasItalic(family),
  };
}

export function lookFromWordStyle(
  style: WordStyle,
  baseSizePx: number,
): RoleLook {
  const layout = style.ownLine
    ? "ownLine"
    : style.groupRun
      ? "overlapRun"
      : "inline";
  return {
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    sizePx: style.sizePx,
    scale: style.sizePx ? style.sizePx / baseSizePx : undefined,
    lineHeight: style.lineHeight,
    letterSpacingPx: style.letterSpacingPx,
    casing: style.casing,
    fill: style.fill,
    sheen: style.sheen,
    stroke: style.stroke,
    shadows: style.shadows,
    glow: style.glow,
    glowLayers: style.glowLayers,
    dropShadow: style.dropShadow,
    layout,
    overlapPrevPx: style.overlapPrevPx,
    fitMaxWidthPx: style.fitMaxWidthPx,
    zIndex: style.zIndex,
    italic: style.fontStyle === "italic",
  };
}

export function lookToWordStyle(
  look: RoleLook,
  template: CaptionTemplate,
): WordStyle {
  const sizePx =
    look.sizePx ??
    (look.scale ? Math.round(template.font.sizePx * look.scale) : undefined);
  return {
    fontFamily: look.fontFamily,
    fontWeight: look.fontWeight,
    sizePx,
    lineHeight: look.lineHeight,
    letterSpacingPx: look.letterSpacingPx,
    casing: look.casing,
    fill: look.fill,
    sheen: look.sheen,
    stroke: look.stroke,
    shadows: look.shadows,
    glow: look.glow,
    glowLayers: look.glowLayers,
    dropShadow: look.dropShadow,
    ownLine: look.layout === "ownLine",
    groupRun: look.layout === "overlapRun",
    overlapPrevPx: look.overlapPrevPx,
    fitMaxWidthPx: look.fitMaxWidthPx,
    zIndex: look.zIndex,
    fontStyle: look.italic ? "italic" : undefined,
  };
}

/**
 * A word with no style is the normal look. Its shadow comes from that look,
 * so a single-font template does not keep the shadow only on emphasized words.
 * A styled word uses its own shadow, including none.
 */
export function dropShadowForWord(
  template: CaptionTemplate,
  style: WordStyle | undefined,
): DropShadow | undefined {
  if (style) {
    return style.dropShadow;
  }
  return template.looks?.normal.dropShadow;
}

function withFont(style: WordStyle, text: string, template: CaptionTemplate): WordStyle {
  const family = coveringFont(style.fontFamily, text, template.font.family);
  if (!style.fontFamily || family === style.fontFamily) {
    return style;
  }
  return { ...style, fontFamily: family };
}

function recolor(style: WordStyle, color: string): WordStyle {
  return { ...style, fill: solid(color) };
}

function normalFill(template: CaptionTemplate): Fill {
  return template.looks?.normal.fill ?? template.fill;
}

function specialLook(template: CaptionTemplate): RoleLook {
  const special = template.looks?.special ?? fallbackLook(template, "accent");
  if (isDuoTemplate(template)) {
    return special;
  }
  return { ...special, fill: normalFill(template) };
}

export function resolvePageLooks(
  words: readonly Word[],
  template: CaptionTemplate,
): PreparedStyle[] {
  const maxColored = template.looks?.maxColoredPerPage ?? 1;
  const altColor = template.looks?.altColor ?? "#FFFFFF";
  const base = lookToWordStyle(specialLook(template), template);
  const prepared: PreparedStyle[] = [];
  let lastSpecialIndex = -2;
  let chosen = 0;
  words.forEach((word, index) => {
    if (!word.important) {
      return;
    }
    if (index === lastSpecialIndex + 1 || chosen >= maxColored) {
      return;
    }
    const alt = chosen > 0;
    const colored = alt && isDuoTemplate(template) ? recolor(base, altColor) : base;
    const wordStyle = withFont(colored, word.text, template);
    const styleId =
      wordStyle.fontFamily === colored.fontFamily
        ? alt
          ? "specialAlt"
          : "special"
        : `special__${word.id}`;
    prepared.push({ wordId: word.id, styleId, wordStyle, alt });
    lastSpecialIndex = index;
    chosen += 1;
  });
  return prepared;
}

export function prepareLineForRender(
  words: readonly Word[],
  template: CaptionTemplate,
): { words: Word[]; template: CaptionTemplate } {
  const looks = resolvePageLooks(words, template);
  if (looks.length === 0) {
    const plain = words.map((word) => {
      if (word.style === undefined) {
        return word;
      }
      const next = { ...word };
      delete next.style;
      return next;
    });
    return { words: plain, template };
  }
  const byId = new Map(looks.map((look) => [look.wordId, look]));
  const wordStyles = { ...(template.wordStyles ?? {}) };
  for (const look of looks) {
    wordStyles[look.styleId] = look.wordStyle;
  }
  const nextWords = words.map((word) => {
    const look = byId.get(word.id);
    if (!look) {
      if (word.style === undefined) {
        return word;
      }
      const next = { ...word };
      delete next.style;
      return next;
    }
    return { ...word, style: look.styleId };
  });
  return {
    words: nextWords,
    template: { ...template, wordStyles },
  };
}
