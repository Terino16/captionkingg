import { z } from "zod";
import { videoMetadata, type VideoMetadata } from "@/lib/media/metadata";

const ffprobeOutput = z.object({
  streams: z
    .array(
      z.object({
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        avg_frame_rate: z.string().optional(),
        r_frame_rate: z.string().optional(),
      }),
    )
    .min(1),
  format: z
    .object({
      duration: z.string().optional(),
    })
    .optional(),
});

export type FfprobeParseResult =
  | { ok: true; media: VideoMetadata }
  | { ok: false; reason: "incomplete" | "duration" | "fps_range"; fps?: number };

function frameRate(value: string | undefined): number | null {
  if (!value || value === "0/0") {
    return null;
  }
  const [rawNum, rawDen] = value.split("/");
  const numerator = Number(rawNum);
  const denominator = rawDen === undefined ? 1 : Number(rawDen);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  const fps = numerator / denominator;
  return Number.isFinite(fps) && fps > 0 ? fps : null;
}

export function parseFfprobeOutput(raw: unknown): FfprobeParseResult {
  const parsed = ffprobeOutput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: "incomplete" };
  }
  const stream = parsed.data.streams[0];
  const width = stream?.width;
  const height = stream?.height;
  const measuredFps = frameRate(stream?.avg_frame_rate) ?? frameRate(stream?.r_frame_rate);
  const durationSeconds = Number(parsed.data.format?.duration);
  if (!width || !height || measuredFps === null || !Number.isFinite(durationSeconds)) {
    return { ok: false, reason: "incomplete" };
  }
  const fps = Math.round(measuredFps);
  if (fps < 24 || fps > 60) {
    return { ok: false, reason: "fps_range", fps };
  }
  const durationMs = Math.round(durationSeconds * 1000);
  if (durationMs <= 0) {
    return { ok: false, reason: "duration" };
  }
  const media = videoMetadata.safeParse({ fps, width, height, durationMs });
  if (!media.success) {
    return { ok: false, reason: "incomplete" };
  }
  return { ok: true, media: media.data };
}
