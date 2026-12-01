import { z } from "zod";

const Shadow = z.object({
  xPx: z.number(),
  yPx: z.number(),
  blurPx: z.number().min(0),
  color: z.string(),
});

const Fill = z.discriminatedUnion("type", [
  z.object({ type: z.literal("solid"), color: z.string() }),
  z.object({
    type: z.literal("gradient"),
    angleDeg: z.number(),
    stops: z
      .array(z.object({ at: z.number().min(0).max(1), color: z.string() }))
      .min(2),
  }),
]);

const Sheen = z.object({
  angleDeg: z.number(),
  color: z.string(),
  fromPct: z.number().min(0).max(100).default(0),
  toPct: z.number().min(0).max(100).default(45),
});

const Stroke = z.object({ color: z.string(), widthPx: z.number() });

const Glow = z.object({
  color: z.string(),
  blurPx: z.number(),
  strength: z.number().int().min(1).max(4),
});

export const GlowLayer = z.object({
  blurPx: z.number().min(0),
  color: z.string(),
  opacity: z.number().min(0).max(1),
  offsetYPx: z.number().optional(),
});

export const DropShadow = z.object({
  yPx: z.number(),
  blurPx: z.number().min(0),
  color: z.string(),
});

export const WordStyle = z.object({
  fontFamily: z.string().optional(),
  fontWeight: z.number().int().optional(),
  sizePx: z.number().optional(),
  lineHeight: z.number().optional(),
  letterSpacingPx: z.number().optional(),
  casing: z.enum(["none", "upper", "lower", "title"]).optional(),
  fill: Fill.optional(),
  sheen: Sheen.nullable().optional(),
  stroke: Stroke.nullable().optional(),
  shadows: z.array(Shadow).optional(),
  glow: Glow.nullable().optional(),
  glowLayers: z.array(GlowLayer).optional(),
  dropShadow: DropShadow.optional(),
  ownLine: z.boolean().optional(),
  groupRun: z.boolean().optional(),
  overlapPrevPx: z.number().optional(),
  fitMaxWidthPx: z.number().positive().optional(),
  zIndex: z.number().int().optional(),
  fontStyle: z.enum(["normal", "italic"]).optional(),
});

export const RoleLook = z.object({
  fontFamily: z.string().optional(),
  fontWeight: z.number().int().optional(),
  scale: z.number().positive().optional(),
  sizePx: z.number().positive().optional(),
  lineHeight: z.number().optional(),
  letterSpacingPx: z.number().optional(),
  casing: z.enum(["none", "upper", "lower", "title"]).optional(),
  fill: Fill.optional(),
  sheen: Sheen.nullable().optional(),
  stroke: Stroke.nullable().optional(),
  shadows: z.array(Shadow).optional(),
  glow: Glow.nullable().optional(),
  glowLayers: z.array(GlowLayer).optional(),
  dropShadow: DropShadow.optional(),
  layout: z.enum(["ownLine", "inline", "overlapRun"]).optional(),
  overlapPrevPx: z.number().optional(),
  fitMaxWidthPx: z.number().positive().optional(),
  zIndex: z.number().int().optional(),
  italic: z.boolean().optional(),
});

export const TemplateRoles = z.object({
  strong: RoleLook.optional(),
  accent: RoleLook.optional(),
  altColor: z.string().optional(),
  altLook: RoleLook.optional(),
  maxColoredPerPage: z.number().int().min(1).optional(),
});

export const AutoStyleRule = z.object({
  match: z.enum(["number"]),
  style: z.string(),
});

export const CaptionTiming = z.object({
  leadMs: z.number().int().nonnegative().default(60),
  maxHoldMs: z.number().int().nonnegative().default(250),
});

export const StarMark = z.object({
  xPct: z.number().min(-50).max(150),
  yPct: z.number().min(-50).max(150),
  sizePx: z.number().positive().max(400),
  rotateDeg: z.number().min(-180).max(180).optional(),
  color: z.string().optional(),
  variant: z.number().int().min(0).max(4).optional(),
});

export const CaptionTemplate = z.object({
  id: z.string(),
  version: z.number().int(),
  name: z.string(),

  font: z.object({
    family: z.string(),
    weight: z.number().int().default(700),
    sizePx: z.number(),
    lineHeight: z.number().default(1.15),
    letterSpacingPx: z.number().default(0),
    casing: z.enum(["none", "upper", "lower", "title"]).default("none"),
  }),

  layout: z.object({
    anchor: z.enum(["top", "center", "bottom"]).default("bottom"),
    yPct: z.number().min(0).max(100).default(18),
    maxWidthPct: z.number().min(30).max(100).default(86),
    align: z.enum(["left", "center", "right"]).default("center"),
    maxWordsPerLine: z.number().int().min(1).max(8).default(3),
    maxCharsPerLine: z.number().int().default(22),
    maxLines: z.number().int().min(1).max(3).default(2),
  }),

  fill: Fill,

  stroke: Stroke.nullable().default(null),
  shadows: z.array(Shadow).default([]),
  glow: Glow.nullable().default(null),

  background: z
    .object({
      color: z.string(),
      opacity: z.number().min(0).max(1),
      paddingXPx: z.number(),
      paddingYPx: z.number(),
      radiusPx: z.number(),
      scope: z.enum(["line", "activeWord"]),
    })
    .nullable()
    .default(null),

  activeWord: z
    .object({
      mode: z.enum(["none", "color", "scale", "background"]),
      color: z.string().optional(),
      scale: z.number().optional(),
      backgroundColor: z.string().optional(),
    })
    .default({ mode: "none" }),

  animation: z.object({
    in: z
      .enum([
        "none",
        "fade",
        "pop",
        "slideUp",
        "bounce",
        "wordReveal",
        "scaleUp",
        "scaleDown",
      ])
      .default("pop"),
    out: z.enum(["none", "fade", "cut", "fadeShrink"]).default("none"),
    durationMs: z.number().int().default(160),
    spring: z
      .object({
        damping: z.number(),
        stiffness: z.number(),
        mass: z.number(),
      })
      .optional(),
    perWordStaggerMs: z.number().int().default(0),
    wordRevealOffsetPx: z.number().optional(),
    unit: z.enum(["word", "line"]).optional(),
    fromScale: z.number().min(0.1).max(2).optional(),
    opacityFrames: z.number().int().min(1).max(60).optional(),
    originY: z.enum(["top", "center", "bottom"]).optional(),
  }),

  wordStyles: z.record(z.string(), WordStyle).optional(),
  timing: CaptionTiming.optional(),
  looks: z
    .object({
      normal: RoleLook,
      special: RoleLook,
      specialFont: z.string().optional(),
      altColor: z.string().default("#FFFFFF"),
      maxColoredPerPage: z.number().int().min(1).default(1),
    })
    .optional(),
  stars: z.array(StarMark).max(8).optional(),
});

export type CaptionTemplate = z.infer<typeof CaptionTemplate>;
export type Shadow = z.infer<typeof Shadow>;
export type Fill = z.infer<typeof Fill>;
export type GlowLayer = z.infer<typeof GlowLayer>;
export type DropShadow = z.infer<typeof DropShadow>;
export type Sheen = z.infer<typeof Sheen>;
export type WordStyle = z.infer<typeof WordStyle>;
export type RoleLook = z.infer<typeof RoleLook>;
export type TemplateRoles = z.infer<typeof TemplateRoles>;
export type AutoStyleRule = z.infer<typeof AutoStyleRule>;
export type CaptionTiming = z.infer<typeof CaptionTiming>;
export type StarMark = z.infer<typeof StarMark>;
