import { describe, expect, it } from "vitest";
import { assemblyRequestFields } from "@/lib/asr/request";
import { transcriptionDelivery } from "@/lib/asr/delivery";
import { shouldIgnoreTranscriptJob } from "@/lib/asr/idempotency";
import {
  ASSEMBLYAI_WEBHOOK_HEADER,
  authorizeWebhookHeader,
  parseWebhookPayload,
  secretsMatch,
} from "@/lib/asr/webhookAuth";
import { buildTimelineFromAsr } from "@/lib/captions/buildProjectTimeline";
import { fpsFromMediaTimes } from "@/lib/media/fps";
import { parseFfprobeOutput } from "@/lib/media/ffprobeParse";
import { Timeline } from "@/lib/timeline/schema";

const media = { fps: 30, width: 1080, height: 1920, durationMs: 8000 };
const src = "https://example.com/video.mp4";
const srcKey = "u/user_123/project_456/orig.mp4";

const mockedWords = [
  { text: "Hello", startMs: 0, endMs: 320, confidence: 0.94 },
  { text: ",", startMs: 320, endMs: 320, confidence: 1 },
  { text: "world", startMs: 360, endMs: 800, confidence: 0.88 },
];

describe("webhook auth", () => {
  it("accepts the matching header and rejects mismatches", () => {
    expect(ASSEMBLYAI_WEBHOOK_HEADER).toBe("X-AssemblyAI-Webhook-Secret");
    expect(secretsMatch("local-secret", "local-secret")).toBe(true);
    expect(secretsMatch("local-secret", "local-secreT")).toBe(false);
    expect(secretsMatch("short", "local-secret")).toBe(false);
    expect(authorizeWebhookHeader(null, "local-secret")).toBe(false);
    expect(authorizeWebhookHeader("", "local-secret")).toBe(false);
    expect(authorizeWebhookHeader("local-secret", "local-secret")).toBe(true);
  });

  it("normalizes the webhook body to a job id and status", () => {
    expect(
      parseWebhookPayload({
        transcript_id: "job_123",
        status: "completed",
      }),
    ).toEqual({ jobId: "job_123", status: "completed" });
  });
});

describe("parseWebhookPayload invalid", () => {
  it("rejects a payload without a transcript id", () => {
    expect(() => parseWebhookPayload({ status: "completed" })).toThrow();
  });
});

describe("transcript idempotency", () => {
  const processing = {
    transcriptStatus: "processing" as const,
    projectStatus: "transcribing" as const,
    projectJobId: "job_123",
  };

  it("processes a job that does not have a transcript yet", () => {
    expect(shouldIgnoreTranscriptJob(null, "job_123")).toBe(false);
    expect(shouldIgnoreTranscriptJob(processing, "job_123")).toBe(false);
  });

  it("ignores a job that already has a transcript", () => {
    expect(
      shouldIgnoreTranscriptJob(
        { ...processing, transcriptStatus: "completed", projectStatus: "ready" },
        "job_123",
      ),
    ).toBe(true);
    expect(
      shouldIgnoreTranscriptJob(
        { ...processing, projectStatus: "ready" },
        "job_123",
      ),
    ).toBe(true);
  });

  it("ignores a webhook for a job the project has replaced", () => {
    expect(shouldIgnoreTranscriptJob(processing, "job_old")).toBe(true);
  });
});

describe("timeline from a mocked provider result", () => {
  it("builds a zod-valid clean-white timeline and keeps word timings", () => {
    const built = buildTimelineFromAsr({
      words: mockedWords,
      language: "en",
      media,
      src,
      srcKey,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    expect(Timeline.parse(built.timeline)).toEqual(built.timeline);
    expect(built.wordCount).toBe(2);
    expect(built.lineCount).toBe(1);
    expect(built.timeline.fps).toBe(30);
    expect(built.timeline.durationMs).toBe(8000);
    const captions = built.timeline.tracks.find((track) => track.type === "captions");
    expect(captions).toMatchObject({
      type: "captions",
      templateId: "clean-white",
      templateVersion: 1,
      language: "en",
      direction: "ltr",
    });
    if (!captions || captions.type !== "captions") {
      return;
    }
    expect(captions.words.map((word) => word.text)).toEqual(["Hello,", "world"]);
    expect(captions.words[0]).toMatchObject({ startMs: 0, endMs: 320 });
  });

  it("does not produce a ready timeline when the result fails the schema", () => {
    const built = buildTimelineFromAsr({
      words: mockedWords,
      language: "en",
      media,
      src: "not a url",
      srcKey,
    });
    expect(built.ok).toBe(false);
    if (built.ok) {
      return;
    }
    expect(built.error).toBe("The transcript could not be turned into a timeline");
    expect(built.error).not.toContain("Hello");
  });

  it("rejects a provider result with no words", () => {
    const built = buildTimelineFromAsr({
      words: [],
      language: "en",
      media,
      src,
      srcKey,
    });
    expect(built).toEqual({ ok: false, error: "AssemblyAI returned no words" });
  });
});

describe("assembly request fields", () => {
  it("selects universal-2, language detection, and webhook auth together", () => {
    expect(
      assemblyRequestFields({
        webhookUrl: "https://captioner.example.com/api/webhooks/assemblyai",
        webhookAuthHeaderName: ASSEMBLYAI_WEBHOOK_HEADER,
        webhookAuthHeaderValue: "secret",
      }),
    ).toEqual({
      speech_models: ["universal-2"],
      language_detection: true,
      webhook_url: "https://captioner.example.com/api/webhooks/assemblyai",
      webhook_auth_header_name: "X-AssemblyAI-Webhook-Secret",
      webhook_auth_header_value: "secret",
    });
  });

  it("omits the webhook when the app is on localhost", () => {
    expect(transcriptionDelivery("http://localhost:3000")).toEqual({ mode: "poll" });
    expect(transcriptionDelivery("http://127.0.0.1:3000")).toEqual({ mode: "poll" });
    expect(assemblyRequestFields({ languageCode: "hi", languageDetection: false })).toEqual({
      speech_models: ["universal-2"],
      language_code: "hi",
    });
    expect(transcriptionDelivery("https://captioner.example.com")).toEqual({
      mode: "webhook",
      webhookUrl: "https://captioner.example.com/api/webhooks/assemblyai",
    });
  });
});

describe("media metadata parsing", () => {
  it("reads ffprobe json without calling ffprobe", () => {
    expect(
      parseFfprobeOutput({
        streams: [{ width: 1080, height: 1920, avg_frame_rate: "30000/1001" }],
        format: { duration: "12.5" },
      }),
    ).toEqual({
      ok: true,
      media: { fps: 30, width: 1080, height: 1920, durationMs: 12500 },
    });
    expect(
      parseFfprobeOutput({
        streams: [{ width: 1080, height: 1920, avg_frame_rate: "120/1" }],
        format: { duration: "2" },
      }).ok,
    ).toBe(false);
  });

  it("estimates fps from presented frame times", () => {
    expect(fpsFromMediaTimes([0, 1 / 30, 2 / 30, 3 / 30])).toBe(30);
    expect(fpsFromMediaTimes([0])).toBeNull();
  });
});
