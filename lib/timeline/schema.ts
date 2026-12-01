import { z } from "zod";

export const Word = z.object({
  id: z.string(),
  text: z.string(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  confidence: z.number().min(0).max(1).optional(),
  edited: z.boolean().default(false),
  style: z.string().optional(),
  important: z.boolean().optional(),
  importantBy: z.enum(["auto", "user"]).optional(),
});

export const VideoClip = z.object({
  id: z.string(),
  type: z.literal("video"),
  src: z.string().url(),
  srcKey: z.string(),
  startMs: z.number().int(),
  inMs: z.number().int(),
  outMs: z.number().int(),
  volume: z.number().min(0).max(1).default(1),
  transitionIn: z
    .object({ type: z.string(), durationMs: z.number().int() })
    .optional(),
  transitionOut: z
    .object({ type: z.string(), durationMs: z.number().int() })
    .optional(),
  effects: z
    .array(
      z.object({ type: z.string(), params: z.record(z.string(), z.unknown()) }),
    )
    .default([]),
});

export const CaptionLine = z.object({
  id: z.string(),
  wordIds: z.array(z.string()).min(1),
  startMs: z.number().int(),
  endMs: z.number().int(),
});

export const CaptionTrack = z.object({
  id: z.string(),
  type: z.literal("captions"),
  templateId: z.string(),
  templateVersion: z.number().int(),
  templateOverrides: z.record(z.string(), z.unknown()).default({}),
  words: z.array(Word),
  lines: z.array(CaptionLine),
  language: z.string(),
  direction: z.enum(["ltr", "rtl"]).default("ltr"),
  emphasis: z
    .object({
      source: z.enum(["ai", "rules"]),
      provider: z.string().optional(),
      model: z.string().optional(),
      hash: z.string(),
      amount: z.enum(["off", "light", "balanced", "heavy"]),
      at: z.number().int(),
      fallbackChain: z
        .array(z.object({ model: z.string(), reason: z.string() }))
        .optional(),
    })
    .optional(),
});

export const VideoTrack = z.object({
  id: z.string(),
  type: z.literal("video"),
  clips: z.array(VideoClip),
});

export const Track = z.discriminatedUnion("type", [VideoTrack, CaptionTrack]);

export const Timeline = z.object({
  schemaVersion: z.literal(1),
  fps: z.number().int().min(24).max(60),
  width: z.number().int(),
  height: z.number().int(),
  durationMs: z.number().int(),
  tracks: z.array(Track),
});

export type Word = z.infer<typeof Word>;
export type VideoClip = z.infer<typeof VideoClip>;
export type CaptionLine = z.infer<typeof CaptionLine>;
export type CaptionTrack = z.infer<typeof CaptionTrack>;
export type VideoTrack = z.infer<typeof VideoTrack>;
export type Track = z.infer<typeof Track>;
export type Timeline = z.infer<typeof Timeline>;
