import { auth } from "@clerk/nextjs/server";
import { fetchMutation } from "convex/nextjs";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { Timeline } from "@/lib/timeline/schema";

const patchTimelineBody = z.object({
  revision: z.number().int().nonnegative(),
  timeline: Timeline,
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:timeline", userId);
  if (limited) {
    return limited;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("invalid_body", "Request body must be valid JSON", 400);
  }

  const parsed = patchTimelineBody.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError("invalid_timeline", "Timeline payload is invalid", 400);
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;

  try {
    const result = await fetchMutation(api.projects.saveTimeline, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId,
      expectedRevision: parsed.data.revision,
      timeline: parsed.data.timeline,
    });

    if (result.status === "not_found") {
      return jsonError("not_found", "Project not found", 404);
    }
    if (result.status === "not_ready") {
      return jsonError("conflict", "Project is not ready for editing", 409);
    }
    if (result.status === "conflict") {
      return jsonError(
        "stale_revision",
        "This project was updated in another session. Reload to get the latest version.",
        409,
      );
    }
    return jsonOk({ revision: result.revision });
  } catch (error) {
    if (error instanceof Error && error.message.includes("ArgumentValidationError")) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("save_failed", "Could not save timeline", 500);
  }
}
