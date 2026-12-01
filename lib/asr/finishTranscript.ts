import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { recordEvent } from "@/lib/analytics/record";
import { createAssemblyAiProvider } from "@/lib/asr/assemblyai";
import type { AsrTranscript } from "@/lib/asr/Provider";
import { shouldIgnoreTranscriptJob } from "@/lib/asr/idempotency";
import { logTranscribedSeconds, safeProviderMessage } from "@/lib/asr/messages";
import { buildTimelineFromAsr } from "@/lib/captions/buildProjectTimeline";
import { getAsrEnv, getInternalApiSecret } from "@/lib/env";
import { videoMetadata } from "@/lib/media/metadata";

export type FinishResult = {
  ignored: boolean;
  status: "created" | "uploading" | "uploaded" | "transcribing" | "ready" | "failed" | "missing";
  wordCount: number;
  lineCount: number;
};

function secrets(): string[] {
  const env = getAsrEnv();
  return [env.ASSEMBLYAI_API_KEY, env.ASSEMBLYAI_WEBHOOK_SECRET];
}

export async function finishTranscriptJob(input: {
  jobId: string;
  mode: "webhook" | "poll";
  fetchTranscript?: (jobId: string) => Promise<AsrTranscript>;
}): Promise<FinishResult> {
  const serverSecret = getInternalApiSecret();
  const job = await fetchQuery(api.transcripts.getJobForServer, {
    serverSecret,
    providerJobId: input.jobId,
  });
  if (!job) {
    return { ignored: true, status: "missing", wordCount: 0, lineCount: 0 };
  }
  if (
    shouldIgnoreTranscriptJob(
      {
        transcriptStatus: job.transcriptStatus,
        projectStatus: job.projectStatus,
        projectJobId: job.projectJobId,
      },
      input.jobId,
    )
  ) {
    return { ignored: true, status: job.projectStatus, wordCount: 0, lineCount: 0 };
  }

  const fetchTranscript = input.fetchTranscript ?? ((jobId: string) => createAssemblyAiProvider().fetchTranscript(jobId));
  const transcript = await fetchTranscript(input.jobId);
  if (transcript.status === "queued" || transcript.status === "processing") {
    if (input.mode === "poll") {
      return { ignored: false, status: "transcribing", wordCount: 0, lineCount: 0 };
    }
    throw new Error("Transcript is not ready");
  }

  if (transcript.status === "error") {
    const committed = await commitFailure({
      serverSecret,
      jobId: input.jobId,
      raw: transcript.raw,
      audioSeconds: transcript.audioSeconds,
      error: transcript.error ?? "Transcription failed",
    });
    return { ignored: committed.ignored, status: committed.status, wordCount: 0, lineCount: 0 };
  }

  const media = videoMetadata.safeParse({
    width: job.width,
    height: job.height,
    fps: job.fps,
    durationMs: job.durationMs,
  });
  if (!media.success) {
    const committed = await commitFailure({
      serverSecret,
      jobId: input.jobId,
      raw: transcript.raw,
      audioSeconds: transcript.audioSeconds,
      error: "Video metadata is missing",
    });
    return { ignored: committed.ignored, status: committed.status, wordCount: 0, lineCount: 0 };
  }

  // Never persist presigned URLs in the saved timeline; preview and Lambda sign fresh URLs.
  const src = `https://source.invalid/${job.sourceKey}`;
  const built = buildTimelineFromAsr({
    words: transcript.words,
    language: transcript.language ?? "und",
    media: media.data,
    src,
    srcKey: job.sourceKey,
  });
  if (!built.ok) {
    const committed = await commitFailure({
      serverSecret,
      jobId: input.jobId,
      raw: transcript.raw,
      audioSeconds: transcript.audioSeconds ?? media.data.durationMs / 1000,
      error: built.error,
    });
    return { ignored: committed.ignored, status: committed.status, wordCount: 0, lineCount: 0 };
  }

  const audioSeconds = transcript.audioSeconds ?? media.data.durationMs / 1000;

  const committed = await fetchMutation(api.transcripts.commitTranscript, {
    serverSecret,
    providerJobId: input.jobId,
    outcome: "completed",
    raw: transcript.raw,
    audioSeconds,
    language: transcript.language,
    model: transcript.model,
    timeline: built.timeline,
    error: null,
  });
  if (!committed.ignored && committed.status === "ready") {
    logTranscribedSeconds({
      seconds: audioSeconds,
      jobId: input.jobId,
      words: built.wordCount,
      lines: built.lineCount,
    });
    await recordEvent({
      name: "transcription_done",
      userId: job.userId,
      props: {
        projectId: job.projectId,
        seconds: audioSeconds,
        wordCount: built.wordCount,
        lineCount: built.lineCount,
      },
    });
    await recordEvent({
      name: "project_ready",
      userId: job.userId,
      props: { projectId: job.projectId },
    });
  }
  return {
    ignored: committed.ignored,
    status: committed.status,
    wordCount: built.wordCount,
    lineCount: built.lineCount,
  };
}

async function commitFailure(input: {
  serverSecret: string;
  jobId: string;
  raw: unknown;
  audioSeconds: number | null;
  error: string;
}) {
  return fetchMutation(api.transcripts.commitTranscript, {
    serverSecret: input.serverSecret,
    providerJobId: input.jobId,
    outcome: "error",
    raw: input.raw,
    audioSeconds: input.audioSeconds,
    language: null,
    model: null,
    timeline: null,
    error: safeProviderMessage(input.error, secrets()),
  });
}
