import { describe, expect, it } from "vitest";
import {
  changeWordText,
  deleteWord,
  insertWordBetween,
  mergeWords,
  splitWord,
} from "@/lib/captions/edit";
import { groupWords, type GroupLayout } from "@/lib/captions/group";
import type { Word } from "@/lib/timeline/schema";

const layout: GroupLayout = {
  maxWordsPerLine: 4,
  maxCharsPerLine: 40,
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

describe("caption edits", () => {
  it("changes text, marks the word edited, and keeps its timing", () => {
    const words = [
      word("w_0", "Hello", 0, 200),
      word("w_1", "there", 200, 500),
    ];
    const lines = groupWords(words, layout);
    const edited = changeWordText(words, lines, layout, "w_0", "Hi");
    expect(edited.words[0]).toMatchObject({
      id: "w_0",
      text: "Hi",
      startMs: 0,
      endMs: 200,
      edited: true,
    });
    expect(edited.words[1]).toMatchObject({ text: "there", edited: false });
    expect(edited.lines[0]?.id).toBe("l_0");
  });

  it("deletes a word without moving its neighbors and drops an empty line", () => {
    const words = [
      word("w_0", "Hello", 0, 300),
      word("w_1", "there", 300, 700),
      word("w_2", "friend", 1200, 1700),
    ];
    const lines = groupWords(words, layout);
    const removed = deleteWord(words, lines, layout, "w_1");
    expect(removed.words.map((item) => item.id)).toEqual(["w_0", "w_2"]);
    expect(removed.words[0]).toMatchObject({ startMs: 0, endMs: 300 });
    expect(removed.words[1]).toMatchObject({ startMs: 1200, endMs: 1700 });
    expect(removed.lines.map((line) => line.id)).toEqual(["l_0", "l_1"]);
    expect(removed.lines[0]?.wordIds).toEqual(["w_0"]);

    const only = deleteWord(words, lines, layout, "w_2");
    expect(only.lines.map((line) => line.id)).toEqual(["l_0"]);
    expect(only.words.map((item) => item.id)).toEqual(["w_0", "w_1"]);
  });

  it("inserts a word into a gap without changing A or B", () => {
    const words = [
      word("w_0", "before", 0, 100),
      word("w_1", "after", 300, 500),
    ];
    const lines = groupWords(words, layout);
    const inserted = insertWordBetween(
      words,
      lines,
      layout,
      "w_0",
      "w_1",
      "mid",
    );
    expect(inserted.words.map((item) => item.text)).toEqual([
      "before",
      "mid",
      "after",
    ]);
    expect(inserted.words[1]).toMatchObject({
      startMs: 100,
      endMs: 300,
      edited: true,
    });
    expect(inserted.words[0]).toMatchObject({ startMs: 0, endMs: 100, edited: false });
    expect(inserted.words[2]).toMatchObject({ startMs: 300, endMs: 500, edited: false });
  });

  it("shares A's duration evenly when there is no gap", () => {
    const words = [
      word("w_0", "before", 0, 200),
      word("w_1", "after", 200, 400),
    ];
    const lines = groupWords(words, layout);
    const inserted = insertWordBetween(
      words,
      lines,
      layout,
      "w_0",
      "w_1",
      "mid",
    );
    expect(inserted.words[0]).toMatchObject({ startMs: 0, endMs: 100, edited: true });
    expect(inserted.words[1]).toMatchObject({
      text: "mid",
      startMs: 100,
      endMs: 200,
      edited: true,
    });
    expect(inserted.words[2]).toMatchObject({
      text: "after",
      startMs: 200,
      endMs: 400,
      edited: false,
    });
  });

  it("splits a word's duration in proportion to character count", () => {
    const words = [word("w_0", "captioning", 0, 1000)];
    const lines = groupWords(words, layout);
    const split = splitWord(words, lines, layout, "w_0", "cap", "tioning");
    expect(split.words).toMatchObject([
      { id: "w_0", text: "cap", startMs: 0, endMs: 300, edited: true },
      { id: "w_1", text: "tioning", startMs: 300, endMs: 1000, edited: true },
    ]);
  });

  it("merges two words from the first start to the second end", () => {
    const words = [
      word("w_0", "Hello", 0, 100),
      word("w_1", "there", 150, 400),
    ];
    const lines = groupWords(words, layout);
    const merged = mergeWords(words, lines, layout, "w_0", "w_1");
    expect(merged.words).toEqual([
      {
        id: "w_0",
        text: "Hello there",
        startMs: 0,
        endMs: 400,
        edited: true,
      },
    ]);
    expect(merged.lines[0]?.wordIds).toEqual(["w_0"]);
  });

  it("keeps line ids outside the edited region", () => {
    const tight: GroupLayout = {
      maxWordsPerLine: 2,
      maxCharsPerLine: 40,
      maxLines: 2,
    };
    const words = [
      word("w_0", "One", 0, 200),
      word("w_1", "Two", 200, 400),
      word("w_2", "Three", 400, 700),
    ];
    const lines = groupWords(words, tight);
    expect(lines.map((line) => line.id)).toEqual(["l_0", "l_1"]);

    const inserted = insertWordBetween(words, lines, tight, "w_0", "w_1", "Mid");
    expect(inserted.lines.map((line) => line.id)).toEqual(["l_0", "l_2", "l_1"]);
    expect(inserted.lines[2]?.wordIds).toEqual(["w_2"]);
    expect(inserted.words[2]).toMatchObject({
      id: "w_1",
      startMs: 200,
      endMs: 400,
    });
  });
});
