import { AssemblyAI } from "assemblyai";
import { z } from "zod";
import type { AsrProvider, AsrStartOptions, AsrTranscript, AsrWebhookEvent } from "@/lib/asr/Provider";
import { assemblyRequestFields, ASSEMBLYAI_SPEECH_MODEL } from "@/lib/asr/request";
import { parseWebhookPayload } from "@/lib/asr/webhookAuth";
import { mapAssemblyWords } from "@/lib/asr/words";
import { safeProviderMessage } from "@/lib/asr/messages";
import { getAsrEnv } from "@/lib/env";

const assemblyWord = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  confidence: z.number().optional(),
});

const assemblyTranscript = z.object({
  id: z.string().min(1),
  status: z.enum(["queued", "processing", "completed", "error"]),
  error: z.string().nullable().optional(),
  language_code: z.string().nullable().optional(),
  audio_duration: z.number().finite().nonnegative().nullable().optional(),
  speech_model_used: z.string().nullable().optional(),
  words: z.unknown().optional(),
});

function client(): AssemblyAI {
  return new AssemblyAI({ apiKey: getAsrEnv().ASSEMBLYAI_API_KEY });
}

function jsonClone(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    throw new Error("AssemblyAI returned an unexpected transcript");
  }
}

function readWords(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  const words = [];
  for (const item of value) {
    const parsed = assemblyWord.safeParse(item);
    if (parsed.success) {
      words.push(parsed.data);
    }
  }
  return mapAssemblyWords(words);
}

export function normalizeAssemblyTranscript(value: unknown): AsrTranscript {
  const parsed = assemblyTranscript.safeParse(value);
  if (!parsed.success) {
    throw new Error("AssemblyAI returned an unexpected transcript");
  }
  const language = parsed.data.language_code?.trim() ?? "";
  const model = parsed.data.speech_model_used?.trim() || ASSEMBLYAI_SPEECH_MODEL;
  return {
    jobId: parsed.data.id,
    status: parsed.data.status,
    language: language.length > 0 ? language : null,
    audioSeconds: parsed.data.audio_duration ?? null,
    model,
    words: readWords(parsed.data.words),
    error:
      parsed.data.status === "error"
        ? safeProviderMessage(parsed.data.error ?? "Transcription failed")
        : null,
    raw: jsonClone(value),
  };
}

async function start(audioUrl: string, opts: AsrStartOptions): Promise<string> {
  const transcript = await client().transcripts.submit({
    audio: audioUrl,
    ...assemblyRequestFields({
      languageDetection: opts.languageDetection,
      languageCode: opts.languageCode,
      webhookUrl: opts.webhookUrl,
      webhookAuthHeaderName: opts.webhookAuthHeaderName,
      webhookAuthHeaderValue: opts.webhookAuthHeaderValue,
    }),
  });
  if (!transcript.id) {
    throw new Error("AssemblyAI did not return a job id");
  }
  return transcript.id;
}

async function parseWebhook(request: Request): Promise<AsrWebhookEvent> {
  const body: unknown = await request.json();
  return parseWebhookPayload(body);
}

async function fetchTranscript(jobId: string): Promise<AsrTranscript> {
  const transcript = await client().transcripts.get(jobId);
  return normalizeAssemblyTranscript(transcript);
}

export function createAssemblyAiProvider(): AsrProvider {
  return { start, parseWebhook, fetchTranscript };
}
