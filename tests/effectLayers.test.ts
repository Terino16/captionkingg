import { describe, expect, it } from "vitest";
import {
  resolveEffectLayers,
  type EffectSource,
} from "@/lib/templates/effectLayers";
import type { Fill } from "@/lib/timeline/template";

const white: Fill = { type: "solid", color: "#FFFFFF" };
const hotRed: Fill = {
  type: "gradient",
  angleDeg: 180,
  stops: [
    { at: 0, color: "#FFB3B3" },
    { at: 1, color: "#FF1A1A" },
  ],
};

function source(patch: Partial<EffectSource> = {}): EffectSource {
  return {
    sizePx: 100,
    fill: white,
    shadows: [],
    glow: null,
    ...patch,
  };
}

describe("legacy glow and shadow conversion", () => {
  it("turns glow.strength into one layer with higher opacity, capped at 1", () => {
    const weak = resolveEffectLayers(
      source({
        glow: { color: "#FF2020", blurPx: 12, strength: 1 },
        sizePx: 160,
      }),
    );
    const strong = resolveEffectLayers(
      source({
        glow: { color: "rgba(255, 32, 32, 0.5)", blurPx: 12, strength: 4 },
        sizePx: 160,
      }),
    );
    expect(weak.glowLayers).toHaveLength(1);
    expect(weak.glowLayers[0]?.opacity).toBe(0.35);
    expect(strong.glowLayers).toHaveLength(1);
    expect(strong.glowLayers[0]?.opacity).toBe(0.7);
  });

  it("turns the shadow list into layers in order and keeps the offset dark shadow as the drop", () => {
    const resolved = resolveEffectLayers(
      source({
        sizePx: 200,
        shadows: [
          { xPx: 0, yPx: 0, blurPx: 10, color: "rgba(255, 30, 30, 0.95)" },
          { xPx: 0, yPx: 0, blurPx: 26, color: "rgba(255, 0, 0, 0.4)" },
          { xPx: 0, yPx: 5, blurPx: 14, color: "rgba(0, 0, 0, 0.5)" },
        ],
      }),
    );
    expect(resolved.glowLayers.map((layer) => layer.blurPx)).toEqual([10, 26]);
    expect(resolved.glowLayers.map((layer) => layer.opacity)).toEqual([0.95, 0.4]);
    expect(resolved.dropShadow).toEqual({
      yPx: 5,
      blurPx: 14,
      color: "rgba(0, 0, 0, 0.5)",
    });
    expect(resolved.warnings).toEqual([]);
  });

  it("caps the outer blur, lowers wide-layer opacity, separates the glow from the fill, and adds a drop", () => {
    const resolved = resolveEffectLayers(
      source({
        sizePx: 100,
        fill: hotRed,
        glow: { color: "#FFB3B3", blurPx: 80, strength: 3 },
      }),
    );
    expect(resolved.glowLayers).toHaveLength(1);
    expect(resolved.glowLayers[0]?.blurPx).toBe(30);
    expect(resolved.dropShadow).toEqual({
      yPx: 3,
      blurPx: 5,
      color: "rgba(0,0,0,0.45)",
    });
    expect(resolved.warnings.some((warning) => warning.includes("capped"))).toBe(true);
    expect(resolved.warnings.some((warning) => warning.includes("darkened"))).toBe(true);
    expect(resolved.warnings.some((warning) => warning.includes("drop shadow added"))).toBe(
      true,
    );
  });

  it("lowers a wider layer when its opacity does not fall", () => {
    const resolved = resolveEffectLayers(
      source({
        sizePx: 200,
        fill: { type: "solid", color: "#FFFFFF" },
        glowLayers: [
          { blurPx: 8, color: "rgb(180, 0, 0)", opacity: 0.4 },
          { blurPx: 24, color: "rgb(180, 0, 0)", opacity: 0.9 },
        ],
        dropShadow: { yPx: 3, blurPx: 5, color: "rgba(0,0,0,0.45)" },
      }),
    );
    const wide = resolved.glowLayers.find((layer) => layer.blurPx === 24);
    const tight = resolved.glowLayers.find((layer) => layer.blurPx === 8);
    expect(tight?.opacity).toBe(0.4);
    expect(wide?.opacity).toBeCloseTo(0.28);
    expect(resolved.warnings.some((warning) => warning.includes("opacity falls"))).toBe(
      true,
    );
  });

  it("keeps an authored stack and does not repeat legacy strength", () => {
    const resolved = resolveEffectLayers(
      source({
        sizePx: 176,
        fill: hotRed,
        glow: { color: "#FF0000", blurPx: 12, strength: 4 },
        shadows: [{ xPx: 0, yPx: 0, blurPx: 40, color: "rgba(255,0,0,0.9)" }],
        glowLayers: [
          { blurPx: 22, color: "rgb(255, 32, 32)", opacity: 0.35 },
          { blurPx: 8, color: "rgb(255, 32, 32)", opacity: 0.6 },
        ],
        dropShadow: { yPx: 3, blurPx: 5, color: "rgba(0,0,0,0.45)" },
      }),
    );
    expect(resolved.glowLayers).toHaveLength(2);
    expect(resolved.warnings).toEqual([]);
  });
});
