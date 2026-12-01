import { describe, expect, it } from "vitest";
import { buildCaptionTrack } from "@/lib/captions/buildTimeline";
import { CaptionTrack } from "@/lib/timeline/schema";
import { CaptionTemplate } from "@/lib/timeline/template";
import type { Word } from "@/lib/timeline/schema";
import cleanWhite from "@/lib/templates/seed/clean-white.json";

function word(
  id: string,
  text: string,
  startMs: number,
  endMs: number,
): Word {
  return { id, text, startMs, endMs, edited: false };
}

describe("buildCaptionTrack", () => {
  const template = CaptionTemplate.parse(cleanWhite);

  it("builds a zod-valid captions track from normalized words", () => {
    const track = buildCaptionTrack({
      words: [
        word("w_0", "Hello", 0, 300),
        word("w_1", "there", 300, 700),
      ],
      template,
      language: "en",
    });
    expect(track).toEqual(CaptionTrack.parse(track));
    expect(track.type).toBe("captions");
    expect(track.templateId).toBe("clean-white");
    expect(track.templateVersion).toBe(1);
    expect(track.language).toBe("en");
    expect(track.direction).toBe("ltr");
    expect(track.lines[0]?.wordIds).toEqual(["w_0", "w_1"]);
    expect(track.lines[0]).toMatchObject({ startMs: 0, endMs: 700 });
  });

  it("segments Chinese before grouping and keeps every line id on the track", () => {
    const track = buildCaptionTrack({
      words: [word("w_0", "你好。世界", 0, 1000)],
      template,
      language: "zh",
    });
    expect(track.words.map((item) => item.text)).toEqual(["你好。", "世界"]);
    const ids = new Set(track.words.map((item) => item.id));
    for (const line of track.lines) {
      expect(line.wordIds.every((id) => ids.has(id))).toBe(true);
    }
  });
});
