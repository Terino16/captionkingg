import type {
  DropShadow,
  Fill,
  GlowLayer,
  Shadow,
} from "../timeline/template";

export type Rgba = {
  r: number;
  g: number;
  b: number;
  a: number;
};

export type LegacyGlow = {
  color: string;
  blurPx: number;
  strength: number;
};

export type EffectSource = {
  glowLayers?: readonly GlowLayer[];
  dropShadow?: DropShadow | null;
  glow?: LegacyGlow | null;
  shadows?: readonly Shadow[];
  sizePx: number;
  fill: Fill;
};

export type ResolvedEffects = {
  glowLayers: GlowLayer[];
  dropShadow: DropShadow | null;
  warnings: string[];
};

export const REQUIRED_DROP: DropShadow = {
  yPx: 3,
  blurPx: 5,
  color: "rgba(0,0,0,0.45)",
};

const STRENGTH_OPACITY = 0.35;

export function parseCssColor(input: string): Rgba | null {
  const value = input.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
  if (hex?.[1]) {
    let body = hex[1];
    if (body.length === 3) {
      body = body
        .split("")
        .map((channel) => channel + channel)
        .join("");
    }
    return {
      r: Number.parseInt(body.slice(0, 2), 16),
      g: Number.parseInt(body.slice(2, 4), 16),
      b: Number.parseInt(body.slice(4, 6), 16),
      a: body.length === 8 ? Number.parseInt(body.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
      value,
    );
  if (!rgb?.[1] || !rgb[2] || !rgb[3]) {
    return null;
  }
  return {
    r: Number(rgb[1]),
    g: Number(rgb[2]),
    b: Number(rgb[3]),
    a: rgb[4] !== undefined ? Number(rgb[4]) : 1,
  };
}

export function colorLightness(color: Rgba): number {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return ((max + min) / 2) * 100;
}

function rgbCss(color: Rgba): string {
  return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function fillLightness(fill: Fill): number | null {
  const colors = fill.type === "solid" ? [fill.color] : fill.stops.map((stop) => stop.color);
  let lightest = 0;
  let found = false;
  for (const color of colors) {
    const parsed = parseCssColor(color);
    if (!parsed) {
      continue;
    }
    found = true;
    lightest = Math.max(lightest, colorLightness(parsed));
  }
  return found ? lightest : null;
}

function darkenUntil(color: Rgba, maxLightness: number): Rgba {
  let next = { ...color };
  for (let step = 0; step < 16; step += 1) {
    if (colorLightness(next) <= maxLightness) {
      return next;
    }
    next = {
      r: next.r * 0.82,
      g: next.g * 0.82,
      b: next.b * 0.82,
      a: next.a,
    };
  }
  return next;
}

function isDropShadow(shadow: Shadow, color: Rgba | null): boolean {
  if (shadow.yPx === 0) {
    return false;
  }
  if (!color) {
    return true;
  }
  return colorLightness(color) < 42;
}

function legacyGlowLayer(glow: LegacyGlow): GlowLayer {
  const parsed = parseCssColor(glow.color);
  const alpha = parsed?.a ?? 1;
  const opacity = Math.min(1, glow.strength * STRENGTH_OPACITY * alpha);
  return {
    blurPx: glow.blurPx,
    color: parsed ? rgbCss(parsed) : glow.color,
    opacity: round3(opacity),
  };
}

function shadowToGlowLayer(shadow: Shadow, color: Rgba | null): GlowLayer {
  const alpha = color?.a ?? 1;
  return {
    blurPx: shadow.blurPx,
    color: color ? rgbCss(color) : shadow.color,
    opacity: round3(Math.min(1, Math.max(0, alpha))),
    offsetYPx: shadow.yPx !== 0 ? shadow.yPx : undefined,
  };
}

function enforceSanity(
  glowLayers: GlowLayer[],
  dropShadow: DropShadow | null,
  sizePx: number,
  fill: Fill,
  warnings: string[],
): DropShadow | null {
  const maxBlur = Math.max(0, sizePx * 0.3);
  for (const layer of glowLayers) {
    if (layer.blurPx > maxBlur) {
      warnings.push(
        `glow blur ${round3(layer.blurPx)}px capped to ${round3(maxBlur)}px (0.3 x size)`,
      );
      layer.blurPx = round3(maxBlur);
    }
  }

  const byBlur = [...glowLayers].sort((a, b) => a.blurPx - b.blurPx);
  for (let index = 1; index < byBlur.length; index += 1) {
    const tighter = byBlur[index - 1];
    const wider = byBlur[index];
    if (!tighter || !wider) {
      continue;
    }
    if (wider.opacity >= tighter.opacity) {
      const next = round3(Math.max(0, tighter.opacity * 0.7));
      warnings.push(
        `glow opacity ${wider.opacity} at ${wider.blurPx}px lowered to ${next} so opacity falls as blur grows`,
      );
      wider.opacity = next;
    }
  }

  const lightest = fillLightness(fill);
  if (lightest !== null) {
    for (const layer of glowLayers) {
      const parsed = parseCssColor(layer.color);
      if (!parsed) {
        continue;
      }
      const gap = lightest - colorLightness(parsed);
      if (gap >= 10) {
        continue;
      }
      const target = Math.max(0, lightest - 10);
      const darkened = darkenUntil(parsed, target);
      warnings.push(
        `glow ${layer.color} is within 10 lightness points of the fill, darkened so the fill stays lighter`,
      );
      layer.color = rgbCss(darkened);
    }
  }

  if (glowLayers.length > 0 && !dropShadow) {
    warnings.push("drop shadow added because a glow is present");
    return { ...REQUIRED_DROP };
  }
  return dropShadow;
}

/**
 * Turns a look's glow and shadows into separate paint layers.
 * An authored glowLayers or dropShadow wins. Otherwise the legacy glow
 * becomes one layer (strength raises opacity, capped at 1) and each
 * shadow becomes a layer in order. Offset dark shadows become the drop.
 */
export function resolveEffectLayers(source: EffectSource): ResolvedEffects {
  const warnings: string[] = [];
  const authored =
    source.glowLayers !== undefined || source.dropShadow !== undefined;
  let glowLayers: GlowLayer[];
  let dropShadow: DropShadow | null;

  if (authored) {
    glowLayers = (source.glowLayers ?? []).map((layer) => ({ ...layer }));
    dropShadow = source.dropShadow ? { ...source.dropShadow } : null;
  } else {
    glowLayers = [];
    dropShadow = null;
    if (source.glow) {
      glowLayers.push(legacyGlowLayer(source.glow));
    }
    for (const shadow of source.shadows ?? []) {
      const parsed = parseCssColor(shadow.color);
      if (isDropShadow(shadow, parsed)) {
        dropShadow = {
          yPx: shadow.yPx,
          blurPx: shadow.blurPx,
          color: shadow.color,
        };
        continue;
      }
      glowLayers.push(shadowToGlowLayer(shadow, parsed));
    }
  }

  dropShadow = enforceSanity(
    glowLayers,
    dropShadow,
    source.sizePx,
    source.fill,
    warnings,
  );
  return { glowLayers, dropShadow, warnings };
}

export function glowLayersBackToFront(layers: readonly GlowLayer[]): GlowLayer[] {
  return layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => b.layer.blurPx - a.layer.blurPx || a.index - b.index)
    .map((entry) => entry.layer);
}

/** CSS filter blur sigma. text-shadow's blur radius is about 2x this sigma. */
export function glowSigmaPx(blurPx: number, px: number): number {
  return (blurPx * px) / 2;
}
