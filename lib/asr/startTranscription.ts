import { ConvexError } from "convex/values";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { recordEvent } from "@/lib/analytics/record";
import { createAssemblyAiProvider } from "@/lib/asr/assemblyai";
import { transcriptionDelivery } from "@/lib/asr/delivery";
import { safeProviderMessage } from "@/lib/asr/messages";
import { ASSEMBLYAI_SPEECH_MODEL } from "@/lib/asr/request";
import { ASSEMBLYAI_WEBHOOK_HEADER } from "@/lib/asr/webhookAuth";
import { createDownloadUrl } from "@/lib/aws/s3";
import { getAsrEnv, getInternalApiSecret } from "@/lib/env";

export async function startTranscription(input: {
  userId: string;
  projectId: Id<"projects">;
  sourceKey: string;
  from: "uploaded" | "failed";
}): Promise<void> {
  const serverSecret = getInternalApiSecret();
  const current = await fetchQuery(api.projects.getForServer, {
    serverSecret,
    userId: input.userId,
    projectId: input.projectId,
  });
  if (!current) {
    throw new Error("Project not found");
  }
  if (current.status === "transcribing" || current.status === "ready") {
    return;
  }
  if (current.status !== input.from) {
    throw new Error("This project cannot start transcription");
  }

  const env = getAsrEnv();
  const delivery = transcriptionDelivery(env.APP_URL);
  let audioUrl: string;
  try {
    audioUrl = await createDownloadUrl(input.sourceKey);
  } catch (error) {
    await failProject(input, safeProviderMessage(error, [env.ASSEMBLYAI_API_KEY, env.ASSEMBLYAI_WEBHOOK_SECRET]));
    throw new Error("Could not prepare the video for transcription");
  }

  let jobId: string;
  try {
    jobId = await createAssemblyAiProvider().start(audioUrl, {
      languageDetection: true,
      ...(delivery.mode === "webhook"
        ? {
            webhookUrl: delivery.webhookUrl,
            webhookAuthHeaderName: ASSEMBLYAI_WEBHOOK_HEADER,
            webhookAuthHeaderValue: env.ASSEMBLYAI_WEBHOOK_SECRET,
          }
        : {}),
    });
  } catch (error) {
    const message = safeProviderMessage(error, [env.ASSEMBLYAI_API_KEY, env.ASSEMBLYAI_WEBHOOK_SECRET]);
    await failProject(input, message);
    throw new Error(message);
  }

  try {
    await fetchMutation(api.transcripts.claimTranscription, {
      serverSecret,
      userId: input.userId,
      projectId: input.projectId,
      providerJobId: jobId,
      model: ASSEMBLYAI_SPEECH_MODEL,
      from: input.from,
    });
    await recordEvent({
      name: "transcription_started",
      userId: input.userId,
      props: { projectId: input.projectId },
    });
  } catch (error) {
    if (convexMessage(error) === "Transcription has already started") {
      return;
    }
    const message = safeProviderMessage(error, [env.ASSEMBLYAI_API_KEY, env.ASSEMBLYAI_WEBHOOK_SECRET]);
    await failProject(input, message);
    throw new Error(message || "Could not start transcription");
  }
}

async function failProject(
  input: { userId: string; projectId: Id<"projects"> },
  error: string,
): Promise<void> {
  try {
    await fetchMutation(api.projects.markFailed, {
      serverSecret: getInternalApiSecret(),
      userId: input.userId,
      projectId: input.projectId,
      error,
    });
  } catch {
    // The original failure is reported to the caller.
  }
}

function convexMessage(error: unknown): string {
  if (error instanceof ConvexError && isRecord(error.data) && typeof error.data.message === "string") {
    return error.data.message;
  }
  return "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
