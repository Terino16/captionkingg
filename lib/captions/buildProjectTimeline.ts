import { buildCaptionTrack } from "@/lib/captions/buildTimeline";
import { normalizeWords, type ProviderWord } from "@/lib/captions/normalize";
import type { VideoMetadata } from "@/lib/media/metadata";
import { Timeline, type Timeline as TimelineType } from "@/lib/timeline/schema";
import { CaptionTemplate } from "@/lib/timeline/template";
import cleanWhite from "@/lib/templates/seed/clean-white.json";

const rtlLanguages = new Set(["ar", "fa", "he", "ur", "yi"]);

export type BuiltProjectTimeline = {
  ok: true;
  timeline: TimelineType;
  wordCount: number;
  lineCount: number;
};

export type RejectedProjectTimeline = {
  ok: false;
  error: string;
};

export function directionForLanguage(language: string): "ltr" | "rtl" {
  const base = language.split(/[_-]/)[0] ?? language;
  return rtlLanguages.has(base) ? "rtl" : "ltr";
}

export function buildTimelineFromAsr(input: {
  words: readonly ProviderWord[];
  language: string;
  media: VideoMetadata;
  src: string;
  srcKey: string;
}): BuiltProjectTimeline | RejectedProjectTimeline {
  if (input.words.length === 0) {
    return { ok: false, error: "AssemblyAI returned no words" };
  }
  try {
    const normalized = normalizeWords(input.words);
    if (normalized.length === 0) {
      return { ok: false, error: "AssemblyAI returned no words" };
    }
    const template = CaptionTemplate.parse(cleanWhite);
    const language = input.language.trim().length > 0 ? input.language.trim() : "und";
    const captions = buildCaptionTrack({
      words: normalized,
      template,
      language,
      direction: directionForLanguage(language),
      pickImportant: true,
    });
    const timeline = Timeline.parse({
      schemaVersion: 1,
      fps: input.media.fps,
      width: input.media.width,
      height: input.media.height,
      durationMs: input.media.durationMs,
      tracks: [
        {
          id: "video",
          type: "video",
          clips: [
            {
              id: "clip",
              type: "video",
              src: input.src,
              srcKey: input.srcKey,
              startMs: 0,
              inMs: 0,
              outMs: input.media.durationMs,
              volume: 1,
              effects: [],
            },
          ],
        },
        captions,
      ],
    });
    return {
      ok: true,
      timeline,
      wordCount: captions.words.length,
      lineCount: captions.lines.length,
    };
  } catch {
    return { ok: false, error: "The transcript could not be turned into a timeline" };
  }
}
