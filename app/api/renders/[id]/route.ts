import { auth } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { recordEvent } from "@/lib/analytics/record";
import { jsonError, jsonOk } from "@/lib/api/http";
import { getProgress, presignOutput } from "@/lib/aws/remotion";
import { getInternalApiSecret } from "@/lib/env";
import { isPendingRemotionId } from "@/lib/renders/prepare";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const { id } = await context.params;
  const renderId = id as Id<"renders">;
  const serverSecret = getInternalApiSecret();

  let render: {
    _id: Id<"renders">;
    projectId: Id<"projects">;
    projectTitle: string;
    status: "queued" | "rendering" | "done" | "failed";
    remotionRenderId: string;
    remotionBucket: string;
    functionName: string;
    progress: number;
    outputKey: string | null;
    error: string | null;
    renderMs: number | null;
    costUsd: number | null;
    outputSizeBytes: number | null;
    timelineRevision: number | null;
  } | null;

  try {
    render = await fetchQuery(api.renders.getForServer, {
      serverSecret,
      userId,
      renderId,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("ArgumentValidationError")) {
      return jsonError("not_found", "Render not found", 404);
    }
    return jsonError("render_status_failed", "Could not load render", 500);
  }

  if (!render) {
    return jsonError("not_found", "Render not found", 404);
  }

  let status = render.status;
  let progress = render.progress;
  let outputKey = render.outputKey;
  let error = render.error;
  let renderMs = render.renderMs;
  let costUsd = render.costUsd;
  let outputSizeBytes = render.outputSizeBytes;

  if (
    (status === "queued" || status === "rendering") &&
    !isPendingRemotionId(render.remotionRenderId)
  ) {
    try {
      const live = await getProgress({
        renderId: render.remotionRenderId,
        bucketName: render.remotionBucket,
        functionName: render.functionName,
      });

      if (live.fatalErrorEncountered) {
        const message = live.error ?? "Render failed on Lambda";
        const marked = await fetchMutation(api.renders.markFailed, {
          serverSecret,
          remotionRenderId: render.remotionRenderId,
          error: message,
        });
        if (marked.renderId) {
          try {
            await fetchMutation(api.billing.refundExportCredits, {
              serverSecret,
              renderId: marked.renderId,
              error: message,
            });
          } catch {
            // The refund key makes a later webhook delivery safe.
          }
        }
        if (!marked.ignored) {
          await recordEvent({
            name: "export_failed",
            userId,
            props: {
              projectId: render.projectId,
              renderId: render._id,
              errorCode: "lambda_error",
            },
          });
        }
        status = "failed";
        error = message;
      } else if (live.done) {
        const marked = await fetchMutation(api.renders.markDone, {
          serverSecret,
          remotionRenderId: render.remotionRenderId,
          outputKey: live.outputKey,
          renderMs: live.renderMs,
          costUsd: live.costUsd,
          outputSizeBytes: live.outputSizeBytes,
        });
        if (!marked.ignored) {
          await recordEvent({
            name: "export_done",
            userId,
            props: {
              projectId: render.projectId,
              renderId: render._id,
              ...(live.renderMs !== null ? { renderMs: live.renderMs } : {}),
              ...(live.costUsd !== null ? { costUsd: live.costUsd } : {}),
              ...(live.outputSizeBytes !== null
                ? { outputSizeBytes: live.outputSizeBytes }
                : {}),
            },
          });
        }
        status = "done";
        progress = 1;
        outputKey = live.outputKey ?? outputKey;
        renderMs = live.renderMs ?? renderMs;
        costUsd = live.costUsd ?? costUsd;
        outputSizeBytes = live.outputSizeBytes ?? outputSizeBytes;
        error = null;
      } else {
        await fetchMutation(api.renders.updateProgress, {
          serverSecret,
          remotionRenderId: render.remotionRenderId,
          progress: live.progress,
          costUsd: live.costUsd,
        });
        status = "rendering";
        progress = Math.max(progress, live.progress);
        costUsd = live.costUsd ?? costUsd;
      }
    } catch {
      return jsonError(
        "render_progress_failed",
        "Could not check Lambda render progress",
        502,
      );
    }
  }

  let downloadUrl: string | null = null;
  if (status === "done" && outputKey) {
    try {
      downloadUrl = await presignOutput({
        bucketName: render.remotionBucket,
        outputKey,
        fileName: render.projectTitle,
      });
    } catch {
      return jsonError(
        "presign_output_failed",
        "Could not sign download URL for the exported video",
        502,
      );
    }
  }

  return jsonOk({
    renderId: render._id,
    remotionRenderId: render.remotionRenderId,
    status,
    progress,
    error,
    renderMs,
    costUsd,
    outputSizeBytes,
    timelineRevision: render.timelineRevision,
    downloadUrl,
  });
}
