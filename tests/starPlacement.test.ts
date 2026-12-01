import { describe, expect, it } from "vitest";
import { placeStarsForWords } from "@/lib/captions/starPlacement";
import type { StarMark } from "@/lib/timeline/template";

const stars: readonly StarMark[] = [
  { xPct: 22, yPct: -14, sizePx: 76, rotateDeg: -6, variant: 0 },
  { xPct: 74, yPct: -22, sizePx: 36, rotateDeg: 8, variant: 1 },
  { xPct: 108, yPct: 108, sizePx: 50, rotateDeg: 5, variant: 3 },
];

function offLetters(star: { xPct: number; yPct: number }): boolean {
  const overX = star.xPct > -2 && star.xPct < 102;
  const overY = star.yPct > -2 && star.yPct < 102;
  return !(overX && overY);
}

describe("placeStarsForWords", () => {
  it("returns nothing when there are no words or no stars", () => {
    expect(placeStarsForWords([], stars)).toEqual([]);
    expect(placeStarsForWords([{ id: "w_0" }], [])).toEqual([]);
  });

  it("keeps the same spots for the same words", () => {
    const words = [{ id: "w_developed" }, { id: "w_by" }];
    expect(placeStarsForWords(words, stars)).toEqual(placeStarsForWords(words, stars));
  });

  it("moves the stars when the words change", () => {
    const first = placeStarsForWords([{ id: "w_developed" }, { id: "w_by" }], stars);
    const second = placeStarsForWords([{ id: "w_caption" }, { id: "w_next" }], stars);
    expect(first).not.toEqual(second);
    expect(first.map((star) => star.wordId)).toEqual(["w_developed", "w_by", "w_developed"]);
    expect(second.map((star) => star.wordId)).toEqual(["w_caption", "w_next", "w_caption"]);
  });

  it("puts every star just outside its word, with distinct spots on one word", () => {
    const placed = placeStarsForWords([{ id: "w_only" }], stars);
    expect(placed).toHaveLength(3);
    expect(placed.every((star) => star.wordId === "w_only")).toBe(true);
    expect(placed.every(offLetters)).toBe(true);
    const spots = placed.map((star) => `${star.xPct},${star.yPct}`);
    expect(new Set(spots).size).toBe(3);
    expect(placed.every((star) => star.rotateDeg >= -180 && star.rotateDeg <= 180)).toBe(true);
  });
});
