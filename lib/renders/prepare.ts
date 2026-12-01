import { templateIdForTimeline } from "../editor/reducer";
import { Timeline, type Timeline as TimelineData } from "../timeline/schema";
import type { TemplateId } from "../../remotion/resolveTemplate";

export type RenderStatus = "queued" | "rendering" | "done" | "failed";

export type RenderInputProps = {
  timeline: TimelineData;
  template: TemplateId;
  watermark?: boolean;
  outputWidth?: number;
  outputHeight?: number;
};

/**
 * Builds Remotion inputProps with a fresh presigned source video URL.
 * Never mutates the saved timeline so signed URLs are never persisted.
 */
export function buildRenderInputProps(
  savedTimeline: TimelineData,
  signedSourceUrl: string,
  options?: {
    watermark?: boolean;
    outputWidth?: number;
    outputHeight?: number;
  },
): RenderInputProps {
  const timeline = Timeline.parse({
    ...savedTimeline,
    tracks: savedTimeline.tracks.map((track) => {
      if (track.type !== "video") {
        return track;
      }
      return {
        ...track,
        clips: track.clips.map((clip) => ({
          ...clip,
          src: signedSourceUrl,
        })),
      };
    }),
  });

  return {
    timeline,
    template: templateIdForTimeline(timeline),
    watermark: options?.watermark === true,
    ...(options?.outputWidth ? { outputWidth: options.outputWidth } : {}),
    ...(options?.outputHeight ? { outputHeight: options.outputHeight } : {}),
  };
}

export function isPendingRemotionId(remotionRenderId: string): boolean {
  return remotionRenderId === "pending" || remotionRenderId.startsWith("pending:");
}

export function hasActiveRender(
  renders: readonly { status: RenderStatus }[],
): boolean {
  return renders.some(
    (render) => render.status === "queued" || render.status === "rendering",
  );
}

export function downloadFileName(projectTitle: string): string {
  const withoutExt = projectTitle.replace(/\.(mp4|mov)$/i, "");
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${slug.length > 0 ? slug : "captioned-video"}.mp4`;
}
