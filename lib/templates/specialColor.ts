import type { Fill, RoleLook } from "../timeline/template";

type Rgb = { r: number; g: number; b: number };

function channels(color: string): Rgb | null {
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

function hex(color: Rgb): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

export function isNearWhite(color: string): boolean {
  const parsed = channels(color);
  if (!parsed) {
    return false;
  }
  return parsed.r >= 220 && parsed.g >= 220 && parsed.b >= 220;
}

function mixWhite(color: string, amount: number): string {
  const parsed = channels(color);
  if (!parsed) {
    return color;
  }
  return hex({
    r: parsed.r + (255 - parsed.r) * amount,
    g: parsed.g + (255 - parsed.g) * amount,
    b: parsed.b + (255 - parsed.b) * amount,
  });
}

function whiteAmount(main: string, stop: string): number {
  const base = channels(main);
  const next = channels(stop);
  if (!base || !next) {
    return 0;
  }
  const samples = [base.r, base.g, base.b].map((channel, index) => {
    const target = [next.r, next.g, next.b][index] ?? channel;
    const room = 255 - channel;
    if (room <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(1, (target - channel) / room));
  });
  return samples.reduce((sum, value) => sum + value, 0) / samples.length;
}

export function fillInk(fill: Fill | undefined): string {
  if (!fill) {
    return "#FFFFFF";
  }
  return darkest(fill);
}

function darkest(fill: Fill): string {
  if (fill.type === "solid") {
    return fill.color;
  }
  let best = fill.stops[0]?.color ?? "#FFFFFF";
  let bestSum = Number.POSITIVE_INFINITY;
  for (const stop of fill.stops) {
    const parsed = channels(stop.color);
    const sum = parsed ? parsed.r + parsed.g + parsed.b : Number.POSITIVE_INFINITY;
    if (sum < bestSum) {
      best = stop.color;
      bestSum = sum;
    }
  }
  return best;
}

function recolorFill(fill: Fill | undefined, color: string): Fill {
  if (!fill || fill.type === "solid") {
    return { type: "solid", color };
  }
  const main = darkest(fill);
  return {
    type: "gradient",
    angleDeg: fill.angleDeg,
    stops: fill.stops.map((stop) => ({
      at: stop.at,
      color: mixWhite(color, whiteAmount(main, stop.color)),
    })),
  };
}

function darkened(color: string, factor: number): string {
  const parsed = channels(color);
  if (!parsed) {
    return "#141414";
  }
  return hex({ r: parsed.r * factor, g: parsed.g * factor, b: parsed.b * factor });
}

export function recolorLook(look: RoleLook, color: string): RoleLook {
  const fill = recolorFill(look.fill, color);
  const nearWhite = isNearWhite(color);
  const stroke = nearWhite
    ? { color: "#141414", widthPx: look.stroke?.widthPx ?? 6 }
    : look.stroke
      ? { ...look.stroke, color: darkened(color, 0.55) }
      : null;
  return {
    ...look,
    fill,
    stroke,
    glowLayers: look.glowLayers?.map((layer) => ({ ...layer, color })),
    glow: look.glow ? { ...look.glow, color } : look.glow,
  };
}
