import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compositionMeta } from "@/lib/timeline/compositionMeta";
import { Timeline, type Timeline as TimelineData } from "@/lib/timeline/schema";

function timeline(overrides: Partial<TimelineData> = {}): TimelineData {
  return Timeline.parse({
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs: 12000,
    tracks: [],
    ...overrides,
  });
}

describe("compositionMeta", () => {
  it("derives duration, fps, and size from the timeline", () => {
    expect(compositionMeta(timeline())).toEqual({
      durationInFrames: 360,
      fps: 30,
      width: 1080,
      height: 1920,
    });
  });

  it("rounds to the nearest frame and stays at least one frame", () => {
    expect(
      compositionMeta(timeline({ durationMs: 1017 })).durationInFrames,
    ).toBe(31);
    expect(
      compositionMeta(timeline({ durationMs: 1001 })).durationInFrames,
    ).toBe(30);
    expect(compositionMeta(timeline({ durationMs: 0 })).durationInFrames).toBe(
      1,
    );
  });

  it("matches the fixture timeline", () => {
    const props = JSON.parse(
      readFileSync(new URL("../fixtures/timeline.json", import.meta.url), "utf8"),
    ) as { timeline: unknown };
    expect(compositionMeta(Timeline.parse(props.timeline))).toEqual({
      durationInFrames: 360,
      fps: 30,
      width: 1080,
      height: 1920,
    });
  });
});
