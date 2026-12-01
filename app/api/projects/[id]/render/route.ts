import { auth } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { recordEvent } from "@/lib/analytics/record";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { convexErrorMessage, isInvalidConvexId } from "@/lib/api/convexError";
import { startRender } from "@/lib/aws/remotion";
import { createDownloadUrl } from "@/lib/aws/s3";
import { getInternalApiSecret } from "@/lib/env";
import { Timeline } from "@/lib/timeline/schema";

const ENTITLEMENT_STATUS: Record<string, number> = {
  NO_CREDITS: 402,
  DURATION_LIMIT: 400,
  DAILY_LIMIT: 429,
  ACTIVE_RENDER_LIMIT: 409,
};

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:render", userId);
  if (limited) {
    return limited;
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  const serverSecret = getInternalApiSecret();

  let project: { status: string; sourceKey: string; title: string } | null;
  try {
    project = await fetchQuery(api.projects.getForRenderServer, {
      serverSecret,
      userId,
      projectId,
    });
  } catch (error) {
    if (isInvalidConvexId(error)) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("render_start_failed", "Could not load project", 500);
  }

  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (project.status !== "ready") {
    return jsonError("conflict", "Project must be ready before exporting", 409);
  }
  if (!project.sourceKey || project.sourceKey === "pending") {
    return jsonError("conflict", "Source video is missing", 409);
  }

  let reserved: Awaited<ReturnType<typeof reserve>>;
  try {
    reserved = await reserve(serverSecret, userId, projectId);
  } catch (error) {
    if (isInvalidConvexId(error) || convexErrorMessage(error) === "Project not found") {
      return jsonError("not_found", "Project not found", 404);
    }
    const message = convexErrorMessage(error);
    if (message === "Project must be ready before exporting" || message === "Source video is missing") {
      return jsonError("conflict", message, 409);
    }
    if (message === "Saved timeline is invalid") {
      return jsonError("invalid_timeline", message, 409);
    }
    return jsonError("render_start_failed", "Could not start export", 500);
  }

  if (!reserved.ok) {
    return jsonError(
      reserved.code,
      reserved.message,
      ENTITLEMENT_STATUS[reserved.code] ?? 400,
    );
  }

  const parsedTimeline = Timeline.safeParse(reserved.timelineSnapshot);
  if (!parsedTimeline.success) {
    await refundReserved(serverSecret, reserved.renderId, "Saved timeline is invalid");
    return jsonError("invalid_timeline", "Saved timeline is invalid", 409);
  }

  let sourceUrl: string;
  try {
    sourceUrl = await createDownloadUrl(project.sourceKey);
  } catch {
    await refundReserved(serverSecret, reserved.renderId, "Could not sign source video URL");
    return jsonError("source_url_failed", "Could not sign source video URL", 502);
  }

  let started: {
    remotionRenderId: string;
    bucketName: string;
    functionName: string;
  };
  try {
    started = await startRender({
      timeline: parsedTimeline.data,
      sourceUrl,
      projectTitle: project.title,
      watermark: reserved.watermark,
      outputWidth: reserved.outputWidth,
      outputHeight: reserved.outputHeight,
    });
  } catch (error) {
    await refundReserved(serverSecret, reserved.renderId, safeError(error));
    return jsonError("render_start_failed", safeError(error), 502);
  }

  try {
    const attached = await fetchMutation(api.renders.attachLambdaTarget, {
      serverSecret,
      userId,
      renderId: reserved.renderId,
      remotionRenderId: started.remotionRenderId,
      remotionBucket: started.bucketName,
      functionName: started.functionName,
    });
    if (!attached.attached) {
      await refundReserved(serverSecret, reserved.renderId, "Could not start export");
      return jsonError("render_start_failed", "Could not start export", 502);
    }
  } catch {
    await refundReserved(serverSecret, reserved.renderId, "Could not start export");
    return jsonError("render_start_failed", "Could not start export", 502);
  }

  await recordEvent({
    name: "export_started",
    userId,
    props: { projectId, renderId: reserved.renderId },
  });

  return jsonOk(
    {
      renderId: reserved.renderId,
      remotionRenderId: started.remotionRenderId,
    },
    201,
  );
}

async function reserve(
  serverSecret: string,
  userId: string,
  projectId: Id<"projects">,
) {
  return fetchMutation(api.billing.reserveExportCredits, {
    serverSecret,
    userId,
    projectId,
  });
}

async function refundReserved(
  serverSecret: string,
  renderId: Id<"renders">,
  error: string,
): Promise<void> {
  try {
    await fetchMutation(api.billing.refundExportCredits, {
      serverSecret,
      renderId,
      error,
    });
  } catch {
    // A later failure webhook refunds the same render once. Do not log the error.
  }
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Could not start export";
  if (
    message.includes("http://") ||
    message.includes("https://") ||
    message.includes("X-Amz-")
  ) {
    return "Could not start export";
  }
  return message.slice(0, 300);
}
