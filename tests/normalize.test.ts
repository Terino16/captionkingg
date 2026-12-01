import { describe, expect, it } from "vitest";
import { normalizeWords } from "@/lib/captions/normalize";

describe("normalizeWords", () => {
  it("returns no words for empty input", () => {
    expect(normalizeWords([])).toEqual([]);
  });

  it("rounds one word to integer milliseconds and assigns w_0", () => {
    expect(
      normalizeWords([
        { text: "Hello", startMs: 10.4, endMs: 20.6, confidence: 0.91 },
      ]),
    ).toEqual([
      {
        id: "w_0",
        text: "Hello",
        startMs: 10,
        endMs: 21,
        confidence: 0.91,
        edited: false,
      },
    ]);
  });

  it("sets end to start + 80 when the rounded end is not after the start", () => {
    expect(
      normalizeWords([{ text: "flat", startMs: 50.2, endMs: 50.4 }]),
    ).toMatchObject([{ id: "w_0", startMs: 50, endMs: 130 }]);
    expect(
      normalizeWords([{ text: "backwards", startMs: 100, endMs: 40 }]),
    ).toMatchObject([{ startMs: 100, endMs: 180 }]);
  });

  it("clamps negative times before repairing the duration", () => {
    expect(
      normalizeWords([{ text: "early", startMs: -5.2, endMs: 20.2 }]),
    ).toMatchObject([{ startMs: 0, endMs: 20 }]);
    expect(
      normalizeWords([{ text: "none", startMs: -20, endMs: -5 }]),
    ).toMatchObject([{ startMs: 0, endMs: 80 }]);
  });

  it("attaches punctuation to the previous word without changing its timing", () => {
    const words = normalizeWords([
      { text: "Hello", startMs: 0, endMs: 100.4, confidence: 0.8 },
      { text: ",", startMs: 100, endMs: 180 },
      { text: "world", startMs: 200.2, endMs: 400.6 },
    ]);
    expect(words).toEqual([
      {
        id: "w_0",
        text: "Hello,",
        startMs: 0,
        endMs: 100,
        confidence: 0.8,
        edited: false,
      },
      {
        id: "w_1",
        text: "world",
        startMs: 200,
        endMs: 401,
        edited: false,
      },
    ]);
  });

  it("keeps a leading punctuation token when nothing precedes it", () => {
    expect(normalizeWords([{ text: "?", startMs: 0, endMs: 40 }])).toMatchObject([
      { id: "w_0", text: "?", startMs: 0, endMs: 40 },
    ]);
  });

  it("drops blank tokens and confidence outside 0 to 1", () => {
    const words = normalizeWords([
      { text: "   ", startMs: 0, endMs: 10 },
      { text: "Hi", startMs: 10, endMs: 80, confidence: 1.4 },
    ]);
    expect(words).toEqual([
      { id: "w_0", text: "Hi", startMs: 10, endMs: 80, edited: false },
    ]);
  });
});
