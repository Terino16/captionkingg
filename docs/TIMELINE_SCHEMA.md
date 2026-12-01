# Timeline Schema (v1)

This is the contract between the editor, the database, the preview and the renderer. Change it carefully and always bump `schemaVersion`.

## Principles

- Times are integer **milliseconds** on the output timeline.
- Frame = `Math.round(timeMs / 1000 * fps)`. Never store frames.
- Every clip has a stable string `id`.
- Unknown future fields must not break parsing: use zod `.passthrough()` only at documented extension points.
- Everything the renderer needs is a URL or inline data. No lookups at render time.

## TypeScript / zod (put in `lib/timeline/schema.ts`)

```ts
import { z } from "zod";

export const Word = z.object({
  id: z.string(),
  text: z.string(),            // display text, may be edited by the user
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  confidence: z.number().min(0).max(1).optional(),
  edited: z.boolean().default(false),
});

export const VideoClip = z.object({
  id: z.string(),
  type: z.literal("video"),
  src: z.string().url(),       // presigned URL resolved before render
  srcKey: z.string(),          // S3 key, source of truth (URL is regenerated)
  startMs: z.number().int(),   // position on the output timeline
  inMs: z.number().int(),      // trim start inside the source
  outMs: z.number().int(),     // trim end inside the source
  volume: z.number().min(0).max(1).default(1),
  // reserved for later, ignored by v1 renderer:
  transitionIn: z.object({ type: z.string(), durationMs: z.number().int() }).optional(),
  transitionOut: z.object({ type: z.string(), durationMs: z.number().int() }).optional(),
  effects: z.array(z.object({ type: z.string(), params: z.record(z.unknown()) })).default([]),
});

export const CaptionLine = z.object({
  id: z.string(),
  wordIds: z.array(z.string()).min(1),
  startMs: z.number().int(),   // derived from words, cached for speed
  endMs: z.number().int(),
});

export const CaptionTrack = z.object({
  id: z.string(),
  type: z.literal("captions"),
  templateId: z.string(),
  templateVersion: z.number().int(),
  templateOverrides: z.record(z.unknown()).default({}), // user tweaks (color, size, y position)
  words: z.array(Word),
  lines: z.array(CaptionLine),
  language: z.string(),        // e.g. "en", "hi"
  direction: z.enum(["ltr", "rtl"]).default("ltr"),
});

export const VideoTrack = z.object({
  id: z.string(),
  type: z.literal("video"),
  clips: z.array(VideoClip),
});

// Reserved (not built in MVP): overlay (images, stickers, AI inserts as clips), audio
export const Track = z.discriminatedUnion("type", [VideoTrack, CaptionTrack]);

export const Timeline = z.object({
  schemaVersion: z.literal(1),
  fps: z.number().int().min(24).max(60),
  width: z.number().int(),
  height: z.number().int(),
  durationMs: z.number().int(),
  tracks: z.array(Track),
});
export type Timeline = z.infer<typeof Timeline>;
```

## Rules

- `CaptionTrack.words` is the only place spoken-word timing lives. Lines reference words by id. Editing text changes `Word.text` only, never timings (see `CAPTION_SYNC.md` for insert and delete rules).
- `templateOverrides` is merged over the template at render time with `lib/captions/resolveTemplate.ts`. The template JSON itself is never mutated by users.
- The video track's `src` is a presigned URL. Regenerate it right before preview load and right before render, with expiry longer than the longest possible render (at least 1 hour).
- `durationMs` is the max end of all clips on the video track. The Remotion composition derives its duration from it via `calculateMetadata`.

## Migrations

- Add `lib/timeline/migrate.ts` with `migrate(raw): Timeline` that upgrades older `schemaVersion` values step by step.
- Always run `migrate` then `Timeline.parse` when loading a project from Convex.

## Example (abbreviated)

```json
{
  "schemaVersion": 1,
  "fps": 30, "width": 1080, "height": 1920, "durationMs": 42300,
  "tracks": [
    { "id": "t1", "type": "video", "clips": [
      { "id": "c1", "type": "video", "src": "https://...", "srcKey": "u/abc/orig.mp4",
        "startMs": 0, "inMs": 0, "outMs": 42300, "volume": 1, "effects": [] }
    ]},
    { "id": "t2", "type": "captions", "templateId": "clean-white", "templateVersion": 1,
      "templateOverrides": {}, "language": "en", "direction": "ltr",
      "words": [{ "id": "w1", "text": "Stop", "startMs": 120, "endMs": 420, "edited": false }],
      "lines": [{ "id": "l1", "wordIds": ["w1"], "startMs": 120, "endMs": 420 }] }
  ]
}
```
