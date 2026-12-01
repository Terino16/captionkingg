import { describe, expect, it } from "vitest";
import {
  groupWords,
  segmentCjkWords,
  type GroupLayout,
} from "@/lib/captions/group";
import type { Word } from "@/lib/timeline/schema";

const layout: GroupLayout = {
  maxWordsPerLine: 3,
  maxCharsPerLine: 22,
  maxLines: 2,
};

function word(
  id: string,
  text: string,
  startMs: number,
  endMs: number,
): Word {
  return { id, text, startMs, endMs, edited: false };
}

function texts(words: readonly Word[], lines: { wordIds: string[] }[]): string[][] {
  return lines.map((line) =>
    line.wordIds.map((id) => words.find((candidate) => candidate.id === id)?.text ?? ""),
  );
}

describe("groupWords", () => {
  it("returns no lines for empty input", () => {
    expect(groupWords([], layout)).toEqual([]);
  });

  it("keeps a single word on one line", () => {
    const words = [word("w_0", "Hello", 0, 400)];
    const lines = groupWords(words, layout);
    expect(lines).toEqual([
      { id: "l_0", wordIds: ["w_0"], startMs: 0, endMs: 400 },
    ]);
  });

  it("keeps words with equal timestamps on the same line", () => {
    const words = [
      word("w_0", "same", 100, 100),
      word("w_1", "time", 100, 100),
    ];
    const lines = groupWords(words, layout);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.wordIds).toEqual(["w_0", "w_1"]);
    expect(lines[0]).toMatchObject({ startMs: 100, endMs: 100 });
  });

  it("starts a new line only when a pause is greater than 350ms", () => {
    const words = [
      word("w_0", "stay", 0, 200),
      word("w_1", "here", 550, 700),
      word("w_2", "break", 1051, 1500),
    ];
    const lines = groupWords(words, layout);
    expect(texts(words, lines)).toEqual([["stay", "here"], ["break"]]);
  });

  it("starts a new line after . ? ! the Hindi danda and the CJK full stop", () => {
    const endings = [".", "?", "!", "।", "。"];
    for (const ending of endings) {
      const words = [
        word("w_0", `done${ending}`, 0, 300),
        word("w_1", "next", 300, 600),
      ];
      const lines = groupWords(words, { ...layout, maxWordsPerLine: 8 });
      expect(texts(words, lines)).toEqual([[`done${ending}`], ["next"]]);
    }
  });

  it("groups Hindi text and breaks on the danda", () => {
    const words = [
      word("w_0", "यह", 0, 200),
      word("w_1", "ठीक", 200, 400),
      word("w_2", "है।", 400, 700),
      word("w_3", "अगला", 700, 1000),
    ];
    const lines = groupWords(words, { ...layout, maxWordsPerLine: 8 });
    expect(texts(words, lines)).toEqual([
      ["यह", "ठीक", "है।"],
      ["अगला"],
    ]);
    expect(lines[0]).toMatchObject({ startMs: 0, endMs: 700 });
    expect(lines[1]).toMatchObject({ startMs: 700, endMs: 1000 });
  });

  it("starts a new line at maxWordsPerLine and maxCharsPerLine", () => {
    const byWords = groupWords(
      [
        word("w_0", "one", 0, 100),
        word("w_1", "two", 100, 200),
        word("w_2", "three", 200, 300),
        word("w_3", "four", 300, 400),
      ],
      { ...layout, maxWordsPerLine: 3, maxCharsPerLine: 40 },
    );
    expect(byWords.map((line) => line.wordIds)).toEqual([
      ["w_0", "w_1", "w_2"],
      ["w_3"],
    ]);

    const byChars = groupWords(
      [word("w_0", "ab", 0, 100), word("w_1", "cd", 100, 200)],
      { ...layout, maxWordsPerLine: 8, maxCharsPerLine: 4 },
    );
    expect(byChars.map((line) => line.wordIds)).toEqual([["w_0"], ["w_1"]]);
  });

  it("starts a new line when duration would exceed 2500ms and keeps an exact 2500ms line", () => {
    const exceeded = groupWords(
      [
        word("w_0", "one", 0, 1000),
        word("w_1", "two", 1000, 2000),
        word("w_2", "three", 2000, 2600),
      ],
      { ...layout, maxWordsPerLine: 8, maxCharsPerLine: 40 },
    );
    expect(exceeded.map((line) => line.wordIds)).toEqual([["w_0", "w_1"], ["w_2"]]);

    const exact = groupWords(
      [
        word("w_0", "one", 0, 1000),
        word("w_1", "two", 1000, 2000),
        word("w_2", "three", 2000, 2500),
      ],
      { ...layout, maxWordsPerLine: 8, maxCharsPerLine: 40 },
    );
    expect(exact).toHaveLength(1);
  });

  it("does not split a single word that is longer than the line limits", () => {
    const words = [word("w_0", "supercalifragilistic", 0, 3000)];
    const lines = groupWords(words, {
      maxWordsPerLine: 1,
      maxCharsPerLine: 5,
      maxLines: 2,
    });
    expect(lines).toEqual([
      { id: "l_0", wordIds: ["w_0"], startMs: 0, endMs: 3000 },
    ]);
  });

  it("merges a 1-word line shorter than 250ms into the previous line", () => {
    const words = [
      word("w_0", "Hello", 0, 400),
      word("w_1", "there", 400, 800),
      word("w_2", "Hi", 1200, 1300),
      word("w_3", "friend", 1700, 2200),
    ];
    const lines = groupWords(words, {
      maxWordsPerLine: 4,
      maxCharsPerLine: 40,
      maxLines: 2,
    });
    expect(texts(words, lines)).toEqual([
      ["Hello", "there", "Hi"],
      ["friend"],
    ]);
    expect(lines[0]).toMatchObject({ startMs: 0, endMs: 1300 });
  });

  it("merges a tiny line into the next line when the previous line is full", () => {
    const words = [
      word("w_0", "Hello", 0, 400),
      word("w_1", "there", 400, 800),
      word("w_2", "Hi", 1200, 1300),
      word("w_3", "friend", 1700, 2200),
    ];
    const lines = groupWords(words, {
      maxWordsPerLine: 2,
      maxCharsPerLine: 40,
      maxLines: 2,
    });
    expect(texts(words, lines)).toEqual([
      ["Hello", "there"],
      ["Hi", "friend"],
    ]);
    expect(lines[1]).toMatchObject({ startMs: 1200, endMs: 2200 });
  });

  it("leaves a 250ms one-word line unmerged", () => {
    const words = [
      word("w_0", "Hello", 0, 400),
      word("w_1", "Hi", 800, 1050),
      word("w_2", "next", 1500, 1900),
    ];
    const lines = groupWords(words, {
      maxWordsPerLine: 4,
      maxCharsPerLine: 40,
      maxLines: 2,
    });
    expect(texts(words, lines)).toEqual([["Hello"], ["Hi"], ["next"]]);
  });
});

describe("segmentCjkWords", () => {
  it("splits Chinese with Intl.Segmenter and keeps punctuation on the previous word", () => {
    const segmented = segmentCjkWords(
      [word("w_0", "你好。世界", 0, 1000)],
      "zh",
    );
    expect(segmented.map((item) => item.text)).toEqual(["你好。", "世界"]);
    expect(segmented[0]).toMatchObject({
      id: "w_0",
      startMs: 0,
      endMs: 600,
    });
    expect(segmented[1]).toMatchObject({ startMs: 600, endMs: 1000 });
    expect(segmented.map((item) => item.text).join("")).toBe("你好。世界");
  });

  it("splits Japanese without cutting inside a segmented token", () => {
    const segmented = segmentCjkWords(
      [word("w_0", "私は学生です", 0, 1000)],
      "ja",
    );
    expect(segmented.length).toBeGreaterThan(1);
    expect(segmented.map((item) => item.text).join("")).toBe("私は学生です");
    expect(segmented[0]?.startMs).toBe(0);
    expect(segmented[segmented.length - 1]?.endMs).toBe(1000);
    for (let index = 1; index < segmented.length; index += 1) {
      expect(segmented[index]?.startMs).toBe(segmented[index - 1]?.endMs);
    }
  });

  it("does not segment Latin text", () => {
    const words = [word("w_0", "hello", 0, 200)];
    expect(segmentCjkWords(words, "en")).toEqual(words);
  });
});
