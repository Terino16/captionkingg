import { describe, expect, it } from "vitest";
import { paintedLineHeight } from "@/lib/captions/lineBox";

describe("paintedLineHeight", () => {
  it("lifts tight mix line heights enough to keep descenders", () => {
    expect(paintedLineHeight(0.88)).toBe(1.2);
    expect(paintedLineHeight(0.82)).toBe(1.2);
    expect(paintedLineHeight(0.96)).toBe(1.2);
  });

  it("keeps a line height that already fits the glyphs", () => {
    expect(paintedLineHeight(1.2)).toBe(1.2);
    expect(paintedLineHeight(1.32)).toBe(1.32);
  });
});
