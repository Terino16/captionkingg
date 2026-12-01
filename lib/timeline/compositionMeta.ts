import type { Timeline } from "./schema";

export type CompositionMeta = {
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
};

export function compositionMeta(timeline: Timeline): CompositionMeta {
  const fps = timeline.fps;
  return {
    fps,
    width: timeline.width,
    height: timeline.height,
    durationInFrames: Math.max(
      1,
      Math.round((timeline.durationMs / 1000) * fps),
    ),
  };
}
