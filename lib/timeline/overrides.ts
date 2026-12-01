import { z } from "zod";
import { findFontById } from "../fonts/catalog";
import { isDuoTemplate } from "../templates/resolveRoleLook";
import { recolorLook } from "../templates/specialColor";
import {
  clampLookValue,
  overlapAfterCollision,
  type LookTweakKey,
} from "./lookScale";
import type { CaptionTemplate, RoleLook } from "./template";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const AnimationInOverride = z.enum([
  "none",
  "fade",
  "pop",
  "slideUp",
  "bounce",
  "wordReveal",
  "scaleUp",
  "scaleDown",
]);

export type AnimationInOverride = z.infer<typeof AnimationInOverride>;

const LookTweaks = z.object({
  textScale: z.number().optional(),
  tracking: z.number().optional(),
  lineHeightScale: z.number().optional(),
  specialColor: hexColor.optional(),
});

export const TemplateOverrides = z.object({
  fontSizePx: z.number().min(20).max(200).optional(),
  yPct: z.number().min(0).max(100).optional(),
  primaryColor: hexColor.optional(),
  activeWordColor: hexColor.optional(),
  fontId: z.string().min(1).optional(),
  animationIn: AnimationInOverride.optional(),
  animationSpeed: z.number().min(0.4).max(2.5).optional(),
  specialColor: hexColor.optional(),
  textScale: z.number().optional(),
  tracking: z.number().optional(),
  lineHeightScale: z.number().optional(),
  looksByTemplate: z.record(z.string(), LookTweaks).optional(),
});

export type TemplateOverrides = z.infer<typeof TemplateOverrides>;

function clampTweak(key: LookTweakKey, value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }
  return clampLookValue(key, value);
}

function clampTweaks(tweaks: z.infer<typeof LookTweaks>): z.infer<typeof LookTweaks> {
  const next: z.infer<typeof LookTweaks> = {};
  const textScale = clampTweak("textScale", tweaks.textScale);
  const tracking = clampTweak("tracking", tweaks.tracking);
  const lineHeightScale = clampTweak("lineHeightScale", tweaks.lineHeightScale);
  if (textScale !== undefined) next.textScale = textScale;
  if (tracking !== undefined) next.tracking = tracking;
  if (lineHeightScale !== undefined) next.lineHeightScale = lineHeightScale;
  if (tweaks.specialColor) next.specialColor = tweaks.specialColor;
  return next;
}

export function parseTemplateOverrides(
  raw: Record<string, unknown>,
): TemplateOverrides {
  const parsed = TemplateOverrides.safeParse(raw);
  if (parsed.success) {
    return clampStoredOverrides(parsed.data);
  }
  const result: TemplateOverrides = {};
  const fontSize = z.number().min(20).max(200).safeParse(raw.fontSizePx);
  if (fontSize.success) result.fontSizePx = fontSize.data;
  const yPct = z.number().min(0).max(100).safeParse(raw.yPct);
  if (yPct.success) result.yPct = yPct.data;
  const primaryColor = hexColor.safeParse(raw.primaryColor);
  if (primaryColor.success) result.primaryColor = primaryColor.data;
  const activeWordColor = hexColor.safeParse(raw.activeWordColor);
  if (activeWordColor.success) result.activeWordColor = activeWordColor.data;
  const fontId = z.string().min(1).safeParse(raw.fontId);
  if (fontId.success) result.fontId = fontId.data;
  const animationIn = AnimationInOverride.safeParse(raw.animationIn);
  if (animationIn.success) result.animationIn = animationIn.data;
  const animationSpeed = z.number().min(0.4).max(2.5).safeParse(raw.animationSpeed);
  if (animationSpeed.success) result.animationSpeed = animationSpeed.data;
  const specialColor = hexColor.safeParse(raw.specialColor);
  if (specialColor.success) result.specialColor = specialColor.data;
  const textScale = clampTweak("textScale", raw.textScale);
  if (textScale !== undefined) result.textScale = textScale;
  const tracking = clampTweak("tracking", raw.tracking);
  if (tracking !== undefined) result.tracking = tracking;
  const lineHeightScale = clampTweak("lineHeightScale", raw.lineHeightScale);
  if (lineHeightScale !== undefined) result.lineHeightScale = lineHeightScale;
  return clampStoredOverrides(result);
}

function clampStoredOverrides(overrides: TemplateOverrides): TemplateOverrides {
  const next: TemplateOverrides = { ...overrides };
  const textScale = clampTweak("textScale", overrides.textScale);
  const tracking = clampTweak("tracking", overrides.tracking);
  const lineHeightScale = clampTweak("lineHeightScale", overrides.lineHeightScale);
  if (textScale === undefined) delete next.textScale;
  else next.textScale = textScale;
  if (tracking === undefined) delete next.tracking;
  else next.tracking = tracking;
  if (lineHeightScale === undefined) delete next.lineHeightScale;
  else next.lineHeightScale = lineHeightScale;
  if (overrides.looksByTemplate) {
    const stored: NonNullable<TemplateOverrides["looksByTemplate"]> = {};
    for (const [id, tweaks] of Object.entries(overrides.looksByTemplate)) {
      stored[id] = clampTweaks(tweaks);
    }
    next.looksByTemplate = stored;
  }
  return next;
}

function buildAnimationOverride(
  base: CaptionTemplate["animation"],
  animationIn: AnimationInOverride | undefined,
  speed: number | undefined,
): CaptionTemplate["animation"] {
  let next: CaptionTemplate["animation"] = { ...base };

  if (animationIn !== undefined) {
    if (animationIn === "scaleUp") {
      next = {
        ...next,
        in: "scaleUp",
        durationMs: 140,
        unit: "word",
        fromScale: 0.86,
        opacityFrames: 2,
        originY: "center",
        spring: { damping: 200, stiffness: 520, mass: 0.7 },
      };
    } else if (animationIn === "scaleDown") {
      next = {
        ...next,
        in: "scaleDown",
        durationMs: 140,
        unit: "word",
        fromScale: 1.24,
        opacityFrames: 2,
        originY: "center",
        spring: { damping: 200, stiffness: 520, mass: 0.7 },
      };
    } else if (animationIn === "pop") {
      next = {
        ...next,
        in: "scaleUp",
        durationMs: 150,
        unit: "word",
        fromScale: 0.65,
        opacityFrames: 2,
        originY: "center",
        spring: { damping: 12, stiffness: 360, mass: 0.55 },
      };
    } else if (animationIn === "wordReveal") {
      next = {
        ...next,
        in: "wordReveal",
        durationMs: 100,
      };
    } else {
      next = {
        ...next,
        in: animationIn,
      };
    }
  }

  if (speed !== undefined && speed !== 1) {
    const safeSpeed = Math.max(0.4, Math.min(2.5, speed));
    next = {
      ...next,
      durationMs: Math.max(34, Math.round(next.durationMs / safeSpeed)),
      ...(next.opacityFrames !== undefined
        ? { opacityFrames: Math.max(1, Math.round(next.opacityFrames / safeSpeed)) }
        : {}),
      ...(next.spring
        ? {
            spring: {
              ...next.spring,
              stiffness: Math.round(next.spring.stiffness * safeSpeed),
            },
          }
        : {}),
    };
  }

  return next;
}

function scaleLook(
  look: RoleLook,
  template: CaptionTemplate,
  sizeScale: number,
  tracking: number,
  lineHeightScale: number,
  overlapMultiplier: number,
): RoleLook {
  const baseSize = look.sizePx ?? template.font.sizePx * (look.scale ?? 1);
  const baseLine = look.lineHeight ?? template.font.lineHeight;
  const baseSpacing = look.letterSpacingPx ?? 0;
  const sizePx = Math.max(1, baseSize * sizeScale);
  const next: RoleLook = {
    ...look,
    sizePx,
    lineHeight: Math.max(0.5, baseLine * lineHeightScale),
    letterSpacingPx: baseSpacing + tracking,
  };
  if (look.overlapPrevPx !== undefined) {
    next.overlapPrevPx = Math.max(0, look.overlapPrevPx * overlapMultiplier);
  }
  return next;
}

export function applyTemplateOverrides(
  template: CaptionTemplate,
  rawOverrides: Record<string, unknown>,
): CaptionTemplate {
  const overrides = parseTemplateOverrides(rawOverrides);
  const overrideFont = overrides.fontId
    ? findFontById(overrides.fontId)
    : undefined;
  const sizeRatio =
    overrides.fontSizePx !== undefined && template.font.sizePx > 0
      ? overrides.fontSizePx / template.font.sizePx
      : 1;
  const textScale = (overrides.textScale ?? 1) * sizeRatio;
  const tracking = overrides.tracking ?? 0;
  const lineHeightScale = overrides.lineHeightScale ?? 1;
  const lookChanged = textScale !== 1 || tracking !== 0 || lineHeightScale !== 1;
  const specialColor =
    overrides.specialColor !== undefined && isDuoTemplate(template)
      ? overrides.specialColor
      : undefined;

  if (
    overrides.fontSizePx === undefined &&
    overrides.yPct === undefined &&
    overrides.primaryColor === undefined &&
    overrides.activeWordColor === undefined &&
    overrideFont === undefined &&
    overrides.animationIn === undefined &&
    overrides.animationSpeed === undefined &&
    specialColor === undefined &&
    !lookChanged
  ) {
    return template;
  }

  const normalBox =
    Math.max(1, template.font.sizePx * textScale) *
    Math.max(0.5, template.font.lineHeight * lineHeightScale);
  let looks = template.looks;
  if (looks && (lookChanged || specialColor !== undefined)) {
    let special = scaleLook(
      looks.special,
      template,
      textScale,
      tracking,
      lineHeightScale,
      textScale * lineHeightScale,
    );
    if (specialColor !== undefined) {
      special = recolorLook(special, specialColor);
    }
    if (special.overlapPrevPx !== undefined) {
      special = {
        ...special,
        overlapPrevPx: overlapAfterCollision(special.overlapPrevPx, normalBox),
      };
    }
    looks = {
      ...looks,
      normal: scaleLook(looks.normal, template, textScale, tracking, lineHeightScale, 1),
      special,
    };
  }

  return {
    ...template,
    font: {
      ...template.font,
      ...(overrideFont ? { family: overrideFont.family } : {}),
      sizePx: Math.max(1, template.font.sizePx * textScale),
      letterSpacingPx: template.font.letterSpacingPx + tracking,
      lineHeight: Math.max(0.5, template.font.lineHeight * lineHeightScale),
    },
    layout:
      overrides.yPct === undefined
        ? template.layout
        : { ...template.layout, yPct: overrides.yPct },
    fill:
      overrides.primaryColor === undefined
        ? template.fill
        : { type: "solid", color: overrides.primaryColor },
    activeWord:
      overrides.activeWordColor === undefined
        ? template.activeWord
        : {
            ...template.activeWord,
            mode:
              template.activeWord.mode === "none"
                ? "color"
                : template.activeWord.mode,
            color: overrides.activeWordColor,
          },
    animation:
      overrides.animationIn === undefined &&
      overrides.animationSpeed === undefined
        ? template.animation
        : buildAnimationOverride(
            template.animation,
            overrides.animationIn,
            overrides.animationSpeed,
          ),
    looks,
  };
}
