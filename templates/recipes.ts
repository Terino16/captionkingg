import { findFontById } from "../lib/fonts/catalog";
import { lookFromWordStyle } from "../lib/templates/resolveRoleLook";
import {
  CaptionTemplate,
  type CaptionTemplate as CaptionTemplateType,
} from "../lib/timeline/template";

export type MotionId = "smoothScale" | "popScale";

export type MixedRecipe = {
  id: string;
  name: string;
  baseFontId: string;
  baseWeight?: number;
  baseSizePx?: number;
  baseLineHeight?: number;
  baseLetterSpacingPx?: number;
  baseCasing?: "none" | "upper" | "lower";
  accentFontId: string;
  accentWeight?: number;
  accentSizePx?: number;
  accentLineHeight?: number;
  accentLetterSpacingPx?: number;
  accentCasing?: "none" | "upper" | "lower";
  overlapPrevPx?: number;
  accentColor: string;
  /** Solid ink for the base face. When set, both faces stay flat poster colors. */
  baseColor?: string;
  glowColor: string;
  hotColor: string;
  hotMidColor: string;
  softShadow?: boolean;
  motion: MotionId;
};

export const MOTIONS: Record<MotionId, CaptionTemplateType["animation"]> = {
  smoothScale: {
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
  popScale: {
    in: "scaleUp",
    out: "fadeShrink",
    durationMs: 150,
    spring: { damping: 12, stiffness: 360, mass: 0.55 },
    perWordStaggerMs: 0,
    unit: "word",
    fromScale: 0.65,
    opacityFrames: 2,
    originY: "center",
  },
};

export const MIXED_RECIPES: readonly MixedRecipe[] = [
  {
    id: "satoshi-fire-script",
    name: "Satoshi Fire Script",
    baseFontId: "fontshare-satoshi",
    baseWeight: 900,
    baseSizePx: 112,
    accentFontId: "google-mansalva",
    accentWeight: 400,
    accentSizePx: 146,
    accentColor: "#FF2B2B",
    glowColor: "rgba(255, 30, 30, 0.85)",
    hotColor: "#F01414",
    hotMidColor: "#FF4242",
    motion: "smoothScale",
  },
  {
    id: "clash-gold-script",
    name: "Clash Gold Script",
    baseFontId: "fontshare-clash-display",
    baseWeight: 700,
    baseSizePx: 110,
    accentFontId: "fontshare-telma",
    accentWeight: 700,
    accentSizePx: 138,
    accentColor: "#FFD60A",
    glowColor: "rgba(255, 214, 10, 0.8)",
    hotColor: "#EAB308",
    hotMidColor: "#FDE047",
    motion: "popScale",
  },
  {
    id: "cabinet-pink-script",
    name: "Cabinet Pink Script",
    baseFontId: "fontshare-cabinet-grotesk",
    baseWeight: 800,
    baseSizePx: 112,
    accentFontId: "fontshare-britney",
    accentWeight: 700,
    accentSizePx: 136,
    accentColor: "#FF4DA6",
    glowColor: "rgba(255, 77, 166, 0.85)",
    hotColor: "#EC4899",
    hotMidColor: "#F472B6",
    motion: "popScale",
  },
  {
    id: "outfit-violet-script",
    name: "Outfit Violet Script",
    baseFontId: "google-outfit",
    baseWeight: 800,
    baseSizePx: 112,
    accentFontId: "fontshare-dancing-script",
    accentWeight: 700,
    accentSizePx: 140,
    accentColor: "#C084FC",
    glowColor: "rgba(192, 132, 252, 0.85)",
    hotColor: "#9333EA",
    hotMidColor: "#C084FC",
    motion: "smoothScale",
  },
  {
    id: "satoshi-boska-editorial",
    name: "Satoshi Boska Editorial",
    baseFontId: "fontshare-satoshi",
    baseWeight: 700,
    baseSizePx: 106,
    accentFontId: "fontshare-boska",
    accentWeight: 700,
    accentSizePx: 132,
    accentColor: "#FDE047",
    glowColor: "rgba(253, 224, 71, 0.7)",
    hotColor: "#F59E0B",
    hotMidColor: "#FDE047",
    motion: "smoothScale",
  },
  {
    id: "tanker-sharpie-pop",
    name: "Tanker Sharpie Pop",
    baseFontId: "fontshare-tanker",
    baseWeight: 400,
    baseSizePx: 120,
    baseCasing: "upper",
    accentFontId: "fontshare-sharpie",
    accentWeight: 700,
    accentSizePx: 132,
    accentColor: "#FF2B2B",
    glowColor: "rgba(255, 43, 43, 0.85)",
    hotColor: "#DC2626",
    hotMidColor: "#FF3636",
    motion: "popScale",
  },
  {
    id: "syne-kalam-cyber",
    name: "Syne Kalam Cyber",
    baseFontId: "google-syne",
    baseWeight: 800,
    baseSizePx: 108,
    accentFontId: "fontshare-kalam",
    accentWeight: 700,
    accentSizePx: 138,
    accentColor: "#22D3EE",
    glowColor: "rgba(34, 211, 238, 0.85)",
    hotColor: "#0891B2",
    hotMidColor: "#22D3EE",
    motion: "popScale",
  },

  // Tight editorial 2-font pairings
  {
    id: "editorial-serif-mix",
    name: "Editorial Serif Mix",
    baseFontId: "google-inter",
    baseWeight: 800,
    baseSizePx: 86,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -3.5,
    baseCasing: "lower",
    accentFontId: "google-instrument-serif",
    accentWeight: 400,
    accentSizePx: 146,
    accentLineHeight: 0.88,
    accentLetterSpacingPx: -2.5,
    overlapPrevPx: 16,
    accentColor: "#D9F99D",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#A3E635",
    hotMidColor: "#D9F99D",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "sauce-peace-mix",
    name: "Sauce & Peace",
    baseFontId: "fontshare-general-sans",
    baseWeight: 600,
    baseSizePx: 76,
    baseLineHeight: 0.94,
    baseLetterSpacingPx: -2.5,
    baseCasing: "lower",
    accentFontId: "fontshare-chubbo",
    accentWeight: 700,
    accentSizePx: 126,
    accentLineHeight: 0.86,
    accentLetterSpacingPx: -3.5,
    accentCasing: "lower",
    overlapPrevPx: 12,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#FDE047",
    hotMidColor: "#FEF08A",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "inter-tempting-mix",
    name: "Inter Tempting",
    baseFontId: "google-inter",
    baseWeight: 700,
    baseSizePx: 88,
    baseLineHeight: 0.94,
    baseLetterSpacingPx: -3.5,
    accentFontId: "google-great-vibes",
    accentWeight: 400,
    accentSizePx: 144,
    accentLineHeight: 0.96,
    accentLetterSpacingPx: 0,
    overlapPrevPx: 22,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#38BDF8",
    hotMidColor: "#7DD3FC",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "recoleta-berthold-mix",
    name: "Recoleta Berthold",
    baseFontId: "google-fraunces",
    baseWeight: 600,
    baseSizePx: 86,
    baseLineHeight: 0.94,
    baseLetterSpacingPx: -2.5,
    accentFontId: "google-archivo-black",
    accentWeight: 400,
    accentSizePx: 112,
    accentLineHeight: 0.88,
    accentLetterSpacingPx: -4,
    accentCasing: "upper",
    overlapPrevPx: 10,
    baseColor: "#E7EEF6",
    accentColor: "#E7EEF6",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#F59E0B",
    hotMidColor: "#FCD34D",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "proxima-sailors-mix",
    name: "Proxima Sailors",
    baseFontId: "fontshare-switzer",
    baseWeight: 700,
    baseSizePx: 78,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -3,
    baseCasing: "lower",
    accentFontId: "google-bebas-neue",
    accentWeight: 400,
    accentSizePx: 144,
    accentLineHeight: 0.88,
    accentLetterSpacingPx: -1,
    accentCasing: "upper",
    overlapPrevPx: 10,
    baseColor: "#111111",
    accentColor: "#111111",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#F97316",
    hotMidColor: "#FB923C",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "avant-cooper-mix",
    name: "Avant Cooper",
    baseFontId: "google-poppins",
    baseWeight: 700,
    baseSizePx: 76,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -3,
    baseCasing: "lower",
    accentFontId: "google-fraunces",
    accentWeight: 900,
    accentSizePx: 124,
    accentLineHeight: 0.86,
    accentLetterSpacingPx: -4.5,
    accentCasing: "lower",
    overlapPrevPx: 12,
    baseColor: "#1A3D4F",
    accentColor: "#1A3D4F",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#34D399",
    hotMidColor: "#6EE7B7",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "citadel-helvetica-mix",
    name: "Citadel Helvetica",
    baseFontId: "fontshare-switzer",
    baseWeight: 800,
    baseSizePx: 102,
    baseLineHeight: 0.9,
    baseLetterSpacingPx: -4.5,
    accentFontId: "google-alex-brush",
    accentWeight: 400,
    accentSizePx: 138,
    accentLineHeight: 0.96,
    accentLetterSpacingPx: 0,
    overlapPrevPx: 20,
    baseColor: "#FFFFFF",
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#60A5FA",
    hotMidColor: "#93C5FD",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "tempting-switzer-mix",
    name: "Tempting Switzer",
    baseFontId: "google-great-vibes",
    baseWeight: 400,
    baseSizePx: 96,
    baseLineHeight: 0.96,
    baseLetterSpacingPx: 0,
    accentFontId: "fontshare-switzer",
    accentWeight: 900,
    accentSizePx: 142,
    accentLineHeight: 0.84,
    accentLetterSpacingPx: -6,
    overlapPrevPx: 18,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#F43F5E",
    hotMidColor: "#FB7185",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "tempting-inter-mix",
    name: "Tempting Inter",
    baseFontId: "google-great-vibes",
    baseWeight: 400,
    baseSizePx: 94,
    baseLineHeight: 0.96,
    baseLetterSpacingPx: 0,
    accentFontId: "google-inter",
    accentWeight: 900,
    accentSizePx: 138,
    accentLineHeight: 0.86,
    accentLetterSpacingPx: -6,
    overlapPrevPx: 18,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.55)",
    hotColor: "#38BDF8",
    hotMidColor: "#7DD3FC",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "athelas-vanguard-mix",
    name: "Athelas Vanguard",
    baseFontId: "fontshare-sentient",
    baseWeight: 600,
    baseSizePx: 84,
    baseLineHeight: 0.94,
    baseLetterSpacingPx: -1.5,
    accentFontId: "fontshare-tanker",
    accentWeight: 400,
    accentSizePx: 132,
    accentLineHeight: 0.82,
    accentLetterSpacingPx: -2,
    accentCasing: "upper",
    overlapPrevPx: 8,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#6366F1",
    hotMidColor: "#A5B4FC",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "athelas-moara-mix",
    name: "Athelas Moara",
    baseFontId: "google-lora",
    baseWeight: 600,
    baseSizePx: 82,
    baseLineHeight: 0.94,
    baseLetterSpacingPx: -1.5,
    accentFontId: "google-anton",
    accentWeight: 400,
    accentSizePx: 142,
    accentLineHeight: 0.84,
    accentLetterSpacingPx: -3,
    accentCasing: "upper",
    overlapPrevPx: 10,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#F59E0B",
    hotMidColor: "#FCD34D",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "grotesk-times-mix",
    name: "Grotesk Times",
    baseFontId: "fontshare-cabinet-grotesk",
    baseWeight: 700,
    baseSizePx: 76,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -2,
    accentFontId: "google-playfair-display",
    accentWeight: 900,
    accentSizePx: 136,
    accentLineHeight: 0.86,
    accentLetterSpacingPx: -5.5,
    overlapPrevPx: 14,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.58)",
    hotColor: "#F97316",
    hotMidColor: "#FB923C",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "arial-uber-mix",
    name: "Arial Sans Uber",
    baseFontId: "google-public-sans",
    baseWeight: 700,
    baseSizePx: 76,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -2.5,
    accentFontId: "google-archivo-black",
    accentWeight: 400,
    accentSizePx: 124,
    accentLineHeight: 0.84,
    accentLetterSpacingPx: -4,
    accentCasing: "upper",
    overlapPrevPx: 8,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#FACC15",
    hotMidColor: "#FEF08A",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "shadow-balboa-mix",
    name: "Shadow Balboa",
    baseFontId: "google-shadows-into-light",
    baseWeight: 400,
    baseSizePx: 84,
    baseLineHeight: 0.96,
    baseLetterSpacingPx: 0,
    accentFontId: "google-oswald",
    accentWeight: 700,
    accentSizePx: 148,
    accentLineHeight: 0.86,
    accentLetterSpacingPx: -3,
    accentCasing: "upper",
    overlapPrevPx: 12,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.6)",
    hotColor: "#EF4444",
    hotMidColor: "#F87171",
    softShadow: true,
    motion: "popScale",
  },
  {
    id: "archivo-abril-mix",
    name: "Archivo Abril",
    baseFontId: "google-archivo",
    baseWeight: 500,
    baseSizePx: 78,
    baseLineHeight: 0.92,
    baseLetterSpacingPx: -2,
    baseCasing: "lower",
    accentFontId: "google-abril-fatface",
    accentWeight: 400,
    accentSizePx: 136,
    accentLineHeight: 0.88,
    accentLetterSpacingPx: -3,
    accentCasing: "upper",
    overlapPrevPx: 10,
    accentColor: "#FFFFFF",
    glowColor: "rgba(0, 0, 0, 0.58)",
    hotColor: "#38BDF8",
    hotMidColor: "#7DD3FC",
    softShadow: true,
    motion: "smoothScale",
  },
  {
    id: "breaking-lab-mix",
    name: "Breaking Lab",
    baseFontId: "google-playfair-display",
    baseWeight: 800,
    baseSizePx: 106,
    baseLineHeight: 0.9,
    baseLetterSpacingPx: -3.5,
    accentFontId: "google-inter",
    accentWeight: 700,
    accentSizePx: 92,
    accentLineHeight: 0.92,
    accentLetterSpacingPx: -2.5,
    overlapPrevPx: 12,
    accentColor: "#4ADE80",
    glowColor: "rgba(34, 197, 94, 0.55)",
    hotColor: "#16A34A",
    hotMidColor: "#4ADE80",
    softShadow: true,
    motion: "smoothScale",
  },
];

const DROP_SHADOW = { yPx: 3, blurPx: 5, color: "rgba(0,0,0,0.45)" };

function hexChannels(color: string): { r: number; g: number; b: number } | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match?.[1]) {
    return null;
  }
  return {
    r: Number.parseInt(match[1].slice(0, 2), 16),
    g: Number.parseInt(match[1].slice(2, 4), 16),
    b: Number.parseInt(match[1].slice(4, 6), 16),
  };
}

function hexFromChannels(channels: { r: number; g: number; b: number }): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(channels.r)}${channel(channels.g)}${channel(channels.b)}`;
}

function mixWhite(color: string, amount: number): string {
  const parsed = hexChannels(color);
  if (!parsed) {
    return color;
  }
  return hexFromChannels({
    r: parsed.r + (255 - parsed.r) * amount,
    g: parsed.g + (255 - parsed.g) * amount,
    b: parsed.b + (255 - parsed.b) * amount,
  });
}

function colorLightness(color: string): number {
  const parsed = hexChannels(color);
  if (!parsed) {
    return 50;
  }
  const r = parsed.r / 255;
  const g = parsed.g / 255;
  const b = parsed.b / 255;
  return ((Math.max(r, g, b) + Math.min(r, g, b)) / 2) * 100;
}

function glowInk(fillLight: string, preferred: string): string {
  const parsed = hexChannels(preferred);
  if (!parsed) {
    return preferred;
  }
  const target = colorLightness(fillLight) - 12;
  let next = { ...parsed };
  while (colorLightness(hexFromChannels(next)) > target && (next.r > 1 || next.g > 1 || next.b > 1)) {
    next = { r: next.r * 0.9, g: next.g * 0.9, b: next.b * 0.9 };
  }
  return hexFromChannels(next);
}

export function expandMixedRecipe(recipe: MixedRecipe): CaptionTemplateType {
  const baseFont = findFontById(recipe.baseFontId);
  if (!baseFont) {
    throw new Error(
      `Unknown baseFontId "${recipe.baseFontId}" in mixed recipe "${recipe.id}"`,
    );
  }
  const accentFont = findFontById(recipe.accentFontId);
  if (!accentFont) {
    throw new Error(
      `Unknown accentFontId "${recipe.accentFontId}" in mixed recipe "${recipe.id}"`,
    );
  }
  const baseSize = recipe.baseSizePx ?? 110;
  const accentSize = recipe.accentSizePx ?? 142;

  const flatInk = Boolean(recipe.baseColor) || recipe.softShadow === true;
  const baseFill = recipe.baseColor
    ? { type: "solid" as const, color: recipe.baseColor }
    : {
        type: "gradient" as const,
        angleDeg: 180,
        stops: [
          { at: 0, color: "#FFFFFF" },
          { at: 1, color: "#E4E4E4" },
        ],
      };

  const accentShadows = recipe.softShadow
    ? [
        { xPx: 0, yPx: 6, blurPx: 18, color: "rgba(0, 0, 0, 0.52)" },
        { xPx: 0, yPx: 2, blurPx: 6, color: "rgba(0, 0, 0, 0.35)" },
      ]
    : [
        { xPx: 0, yPx: 0, blurPx: 10, color: recipe.glowColor },
        { xPx: 0, yPx: 0, blurPx: 26, color: recipe.glowColor },
        { xPx: 0, yPx: 4, blurPx: 14, color: "rgba(0, 0, 0, 0.45)" },
      ];

  const parsed = CaptionTemplate.parse({
    id: recipe.id,
    version: 1,
    name: recipe.name,
    font: {
      family: baseFont.family,
      weight: recipe.baseWeight ?? 800,
      sizePx: baseSize,
      lineHeight: recipe.baseLineHeight ?? 1.04,
      letterSpacingPx: recipe.baseLetterSpacingPx ?? -0.5,
      casing: recipe.baseCasing ?? "none",
    },
    layout: {
      anchor: "bottom",
      yPct: 16,
      maxWidthPct: 86,
      align: "center",
      maxWordsPerLine: 5,
      maxCharsPerLine: 28,
      maxLines: 3,
    },
    fill: baseFill,
    stroke: null,
    shadows: [{ xPx: 0, yPx: 6, blurPx: 18, color: "rgba(0, 0, 0, 0.45)" }],
    glow: null,
    background: null,
    activeWord: { mode: "none" },
    animation: MOTIONS[recipe.motion],
    timing: { leadMs: 60, maxHoldMs: 80 },
    wordStyles: {
      hot: {
        fontFamily: baseFont.family,
        fontWeight: recipe.baseWeight ?? 800,
        sizePx: Math.round(baseSize * 1.4),
        lineHeight: 0.94,
        letterSpacingPx: (recipe.baseLetterSpacingPx ?? -0.5) - 1,
        fill: {
          type: "gradient",
          angleDeg: 180,
          stops: [
            { at: 0, color: recipe.hotColor },
            { at: 0.55, color: recipe.hotMidColor },
            { at: 1, color: recipe.hotColor },
          ],
        },
        sheen: {
          angleDeg: 115,
          color: "rgba(255, 255, 255, 0.28)",
          fromPct: 0,
          toPct: 45,
        },
        stroke: null,
        shadows: [],
        glow: null,
        glowLayers: [
          { blurPx: 40, color: glowInk(recipe.hotMidColor, recipe.hotColor), opacity: 0.25 },
          { blurPx: 12, color: glowInk(recipe.hotMidColor, recipe.hotColor), opacity: 0.55 },
        ],
        dropShadow: DROP_SHADOW,
        ownLine: true,
        zIndex: 1,
      },
      script: {
        fontFamily: accentFont.family,
        fontWeight: recipe.accentWeight ?? 400,
        sizePx: accentSize,
        lineHeight: recipe.accentLineHeight ?? 1.12,
        letterSpacingPx: recipe.accentLetterSpacingPx ?? -0.5,
        casing: recipe.accentCasing ?? "none",
        fill: flatInk
          ? { type: "solid" as const, color: recipe.accentColor }
          : {
              type: "gradient" as const,
              angleDeg: 180,
              stops: [
                { at: 0, color: mixWhite(recipe.accentColor, 0.55) },
                { at: 1, color: recipe.accentColor },
              ],
            },
        stroke: flatInk
          ? null
          : {
              color: hexFromChannels({
                r: (hexChannels(recipe.accentColor)?.r ?? 0) * 0.55,
                g: (hexChannels(recipe.accentColor)?.g ?? 0) * 0.55,
                b: (hexChannels(recipe.accentColor)?.b ?? 0) * 0.55,
              }),
              widthPx: 2,
            },
        shadows: flatInk ? accentShadows : [],
        glow: null,
        glowLayers: flatInk
          ? undefined
          : [
              { blurPx: 22, color: recipe.accentColor, opacity: 0.35 },
              { blurPx: 8, color: recipe.accentColor, opacity: 0.6 },
            ],
        dropShadow: flatInk ? undefined : DROP_SHADOW,
        groupRun: true,
        overlapPrevPx: recipe.overlapPrevPx ?? 22,
        fitMaxWidthPx: 540,
        zIndex: 2,
      },
      scriptWhite: {
        fontFamily: accentFont.family,
        fontWeight: recipe.accentWeight ?? 400,
        sizePx: Math.round(accentSize * 0.88),
        lineHeight: recipe.accentLineHeight ?? 1.12,
        letterSpacingPx: recipe.accentLetterSpacingPx ?? 0,
        casing: recipe.accentCasing ?? "none",
        fill: { type: "solid", color: "#FFFFFF" },
        stroke: null,
        shadows: [
          { xPx: 0, yPx: 0, blurPx: 10, color: "rgba(255, 255, 255, 0.55)" },
          { xPx: 0, yPx: 5, blurPx: 14, color: "rgba(0, 0, 0, 0.5)" },
        ],
        glow: null,
        groupRun: true,
        overlapPrevPx: recipe.overlapPrevPx ?? 22,
        fitMaxWidthPx: 540,
        zIndex: 2,
      },
    },
  });
  const script = parsed.wordStyles?.script;
  if (!script) {
    return parsed;
  }
  const rest = { ...parsed };
  delete rest.wordStyles;
  return CaptionTemplate.parse({
    ...rest,
    looks: {
      normal: {
        fontFamily: parsed.font.family,
        fontWeight: parsed.font.weight,
        sizePx: parsed.font.sizePx,
        lineHeight: parsed.font.lineHeight,
        letterSpacingPx: parsed.font.letterSpacingPx,
        casing: parsed.font.casing,
        fill: parsed.fill,
        stroke: parsed.stroke,
        shadows: parsed.shadows,
        layout: "inline",
      },
      special: lookFromWordStyle(script, parsed.font.sizePx),
      specialFont: script.fontFamily,
      altColor: recipe.baseColor ? recipe.accentColor : "#FFFFFF",
      maxColoredPerPage: 1,
    },
  });
}
