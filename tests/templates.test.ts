import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fontFamilies } from "@/lib/fonts/registry";
import { Timeline } from "@/lib/timeline/schema";
import { CaptionTemplate } from "@/lib/timeline/template";
import cleanWhite from "@/lib/templates/seed/clean-white.json";

const registered = new Set<string>(Object.values(fontFamilies));

describe("seed templates", () => {
  it.each([["clean-white", cleanWhite]])(
    "parses %s and uses a registered font",
    (id, seed) => {
      const template = CaptionTemplate.parse(seed);
      expect(template.id).toBe(id);
      expect(registered.has(template.font.family)).toBe(true);
    },
  );
});

describe("fixture timeline", () => {
  it("parses and contains about 30 words for the sample clip", () => {
    const props = JSON.parse(
      readFileSync(new URL("../fixtures/timeline.json", import.meta.url), "utf8"),
    ) as { timeline: unknown; template: string };
    const timeline = Timeline.parse(props.timeline);
    const captions = timeline.tracks.find((track) => track.type === "captions");
    expect(props.template).toBe("clean-white");
    expect(captions?.type).toBe("captions");
    if (captions?.type === "captions") {
      expect(captions.words).toHaveLength(30);
      expect(captions.lines.length).toBeGreaterThan(0);
    }
    const video = timeline.tracks.find((track) => track.type === "video");
    if (video?.type === "video") {
      expect(video.clips[0]?.srcKey).toBe("public/sample.mp4");
    }
  });
});
