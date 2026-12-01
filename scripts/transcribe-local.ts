import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AssemblyAI, type Transcript } from "assemblyai";
import { config as loadEnv } from "dotenv";
import { assemblyRequestFields } from "../lib/asr/request";
import { mapAssemblyWords } from "../lib/asr/words";
import { buildCaptionTrack } from "../lib/captions/buildTimeline";
import { normalizeWords } from "../lib/captions/normalize";
import { parseFfprobeOutput } from "../lib/media/ffprobeParse";
import { Timeline } from "../lib/timeline/schema";
import { CaptionTemplate } from "../lib/timeline/template";
import cleanWhite from "../lib/templates/seed/clean-white.json";

const languages = ["hi", "en", "auto"] as const;
type Lang = (typeof languages)[number];

function probeVideo(videoPath: string): {
  fps: number;
  width: number;
  height: number;
  durationMs: number;
} {
  let raw: string;
  try {
    raw = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,avg_frame_rate,r_frame_rate",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        videoPath,
      ],
      { encoding: "utf8" },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "ffprobe failed";
    fail(`ffprobe failed. ${message}`);
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    fail("ffprobe did not return width, height, frame rate, and duration");
  }
  const parsed = parseFfprobeOutput(parsedJson);
  if (!parsed.ok) {
    if (parsed.reason === "fps_range") {
      fail(`Video fps ${parsed.fps} is outside the timeline range of 24 to 60`);
    }
    if (parsed.reason === "duration") {
      fail("Video duration must be greater than 0");
    }
    fail("ffprobe did not return width, height, frame rate, and duration");
  }
  return parsed.media;
}

const rtlLanguages = new Set(["ar", "fa", "he", "ur", "yi"]);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function isLang(value: string): value is Lang {
  return languages.some((item) => item === value);
}

function parseArgs(argv: readonly string[]): { videoPath: string; lang: Lang } {
  let lang: Lang = "auto";
  const positional: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--lang=")) {
      const value = arg.slice("--lang=".length);
      if (!isLang(value)) {
        fail("Usage: pnpm tsx scripts/transcribe-local.ts <path-to-video> [--lang=hi|en|auto]");
      }
      lang = value;
      continue;
    }
    if (arg.startsWith("-")) {
      fail(`Unknown option "${arg}"`);
    }
    positional.push(arg);
  }
  const videoPath = positional[0];
  if (positional.length !== 1 || !videoPath) {
    fail("Usage: pnpm tsx scripts/transcribe-local.ts <path-to-video> [--lang=hi|en|auto]");
  }
  return { videoPath: path.resolve(videoPath), lang };
}

function readApiKey(): string {
  const envPath = path.resolve(process.cwd(), ".env.local");
  const loaded = loadEnv({ path: envPath });
  if (loaded.error) {
    fail("Could not read .env.local");
  }
  const apiKey = process.env.ASSEMBLYAI_API_KEY;
  if (!apiKey) {
    fail("ASSEMBLYAI_API_KEY is missing from .env.local");
  }
  return apiKey;
}

function clipName(videoPath: string): string {
  const base = path.basename(videoPath, path.extname(videoPath)).trim();
  const safe = base.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "");
  if (safe.length === 0) {
    fail("The video file name is empty");
  }
  return safe;
}

function directionFor(language: string): "ltr" | "rtl" {
  const base = language.split("_")[0] ?? language;
  return rtlLanguages.has(base) ? "rtl" : "ltr";
}

function providerWords(transcript: Transcript) {
  if (transcript.status === "error") {
    fail(transcript.error ?? "Transcription failed");
  }
  const words = transcript.words;
  if (!words || words.length === 0) {
    fail("AssemblyAI returned no words");
  }
  return mapAssemblyWords(words);
}

function formatSeconds(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(3);
}

async function main() {
  const { videoPath, lang } = parseArgs(process.argv.slice(2));
  const apiKey = readApiKey();
  const media = probeVideo(videoPath);
  const name = clipName(videoPath);
  const client = new AssemblyAI({ apiKey });
  const transcript = await client.transcripts.transcribe({
    audio: videoPath,
    ...assemblyRequestFields(
      lang === "auto"
        ? { languageDetection: true }
        : { languageDetection: false, languageCode: lang },
    ),
  });

  const fixtureDir = path.resolve(process.cwd(), "fixtures", "local");
  const publicDir = path.resolve(process.cwd(), "public", "local");
  mkdirSync(fixtureDir, { recursive: true });
  mkdirSync(publicDir, { recursive: true });

  const rawPath = path.join(fixtureDir, `${name}.raw.json`);
  writeFileSync(rawPath, `${JSON.stringify(transcript, null, 2)}\n`);

  const template = CaptionTemplate.parse(cleanWhite);
  const language =
    transcript.language_code && transcript.language_code.length > 0
      ? transcript.language_code
      : lang === "auto"
        ? "und"
        : lang;
  const words = normalizeWords(providerWords(transcript));
  const captions = buildCaptionTrack({
    words,
    template,
    language,
    direction: directionFor(language),
  });
  const videoDest = path.join(publicDir, `${name}.mp4`);
  if (path.resolve(videoPath) !== path.resolve(videoDest)) {
    copyFileSync(videoPath, videoDest);
  }
  const timeline = Timeline.parse({
    schemaVersion: 1,
    fps: media.fps,
    width: media.width,
    height: media.height,
    durationMs: media.durationMs,
    tracks: [
      {
        id: "video",
        type: "video",
        clips: [
          {
            id: "clip",
            type: "video",
            src: `http://localhost:3000/local/${encodeURIComponent(name)}.mp4`,
            srcKey: `public/local/${name}.mp4`,
            startMs: 0,
            inMs: 0,
            outMs: media.durationMs,
            volume: 1,
            effects: [],
          },
        ],
      },
      captions,
    ],
  });
  const timelinePath = path.join(fixtureDir, `${name}.timeline.json`);
  writeFileSync(
    timelinePath,
    `${JSON.stringify({ timeline, template: template.id }, null, 2)}\n`,
  );

  const lowConfidence = captions.words.filter(
    (word) => word.confidence !== undefined && word.confidence < 0.6,
  );
  const average =
    captions.lines.length === 0 ? 0 : captions.words.length / captions.lines.length;
  const seconds = transcript.audio_duration ?? media.durationMs / 1000;
  console.log(`Seconds transcribed: ${formatSeconds(seconds)}`);
  console.log(`Words: ${captions.words.length}`);
  console.log(`Lines: ${captions.lines.length}`);
  console.log(`Average words per line: ${average.toFixed(2)}`);
  if (lowConfidence.length === 0) {
    console.log("Low confidence words (< 0.6): none");
  } else {
    console.log("Low confidence words (< 0.6):");
    for (const word of lowConfidence) {
      console.log(`  ${formatSeconds(word.startMs / 1000)}s  ${word.text}`);
    }
  }
  console.log(`Wrote ${path.relative(process.cwd(), rawPath)}`);
  console.log(`Wrote ${path.relative(process.cwd(), timelinePath)}`);
  console.log(`Wrote ${path.relative(process.cwd(), videoDest)}`);
}

main().catch((error: unknown) => {
  const secret = process.env.ASSEMBLYAI_API_KEY;
  let message = error instanceof Error ? error.message : "Transcription failed";
  if (secret && secret.length > 0) {
    message = message.split(secret).join("[redacted]");
  }
  console.error(message);
  process.exitCode = 1;
});
