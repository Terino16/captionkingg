import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { transcriptionDelivery } from "@/lib/asr/delivery";
import { finishTranscriptJob } from "@/lib/asr/finishTranscript";
import { getAsrEnv, getInternalApiSecret } from "@/lib/env";

/**
 * Development fallback. Production transcription finishes in the AssemblyAI webhook.
 * This route calls AssemblyAI only when APP_URL is localhost, because AssemblyAI
 * cannot deliver a webhook to a loopback address. The projects page calls it every
 * 3 seconds while a project is transcribing.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:sync-transcript", userId);
  if (limited) {
    return limited;
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  let project: { status: string; providerJobId: string | null } | null;
  try {
    project = await fetchQuery(api.projects.getForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("ArgumentValidationError")) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("sync_failed", "Could not check the transcription", 500);
  }
  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (project.status !== "transcribing") {
    return jsonOk({ status: project.status });
  }
  if (transcriptionDelivery(getAsrEnv().APP_URL).mode !== "poll") {
    return jsonOk({ status: "transcribing" as const, mode: "webhook" as const });
  }
  if (!project.providerJobId) {
    return jsonOk({ status: "transcribing" as const });
  }

  try {
    const result = await finishTranscriptJob({
      jobId: project.providerJobId,
      mode: "poll",
    });
    if (result.status === "missing") {
      return jsonOk({ status: "transcribing" as const });
    }
    return jsonOk({
      status: result.status,
      wordCount: result.wordCount,
      lineCount: result.lineCount,
    });
  } catch {
    console.error(`Transcription sync failed project=${projectId}`);
    return jsonError("sync_failed", "Could not check the transcription", 502);
  }
}
