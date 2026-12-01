import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { jsonError, jsonOk } from "@/lib/api/http";
import { startTranscription } from "@/lib/asr/startTranscription";
import { getInternalApiSecret } from "@/lib/env";
import { videoMetadata } from "@/lib/media/metadata";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  let project: {
    status: string;
    sourceKey: string;
    width: number | null;
    height: number | null;
    fps: number | null;
    durationMs: number | null;
  } | null;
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
    return jsonError("retry_failed", "Could not retry transcription", 500);
  }
  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (project.status !== "failed") {
    return jsonError("conflict", "Only a failed transcription can be retried", 409);
  }
  if (
    !videoMetadata.safeParse({
      width: project.width,
      height: project.height,
      fps: project.fps,
      durationMs: project.durationMs,
    }).success
  ) {
    return jsonError(
      "metadata_missing",
      "Video metadata is missing. Upload the video again.",
      409,
    );
  }

  try {
    await startTranscription({
      userId,
      projectId,
      sourceKey: project.sourceKey,
      from: "failed",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not retry transcription";
    return jsonError("transcribe_failed", message, 502);
  }

  return jsonOk({ projectId, status: "transcribing" as const });
}
