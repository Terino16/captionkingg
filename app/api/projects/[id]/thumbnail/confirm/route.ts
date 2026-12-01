import { auth } from "@clerk/nextjs/server";
import { fetchMutation } from "convex/nextjs";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { headObject } from "@/lib/aws/s3";
import { convexErrorMessage, isInvalidConvexId } from "@/lib/api/convexError";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { ABSOLUTE_MAX_DURATION_MS } from "@/lib/billing/plans";
import { MAX_THUMB_BYTES } from "@/lib/projects/thumbnail";
import { thumbObjectKey } from "@/lib/uploads/request";

const bodySchema = z.object({
  durationMs: z.number().int().positive().max(ABSOLUTE_MAX_DURATION_MS).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }
  const limited = await enforceRateLimit("projects:thumbnail", userId);
  if (limited) {
    return limited;
  }
  const { id } = await context.params;
  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      return jsonError("invalid_body", "Request body must be JSON", 400);
    }
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("invalid_body", "Could not save the thumbnail", 400);
  }
  let key: string;
  try {
    key = thumbObjectKey(userId, id);
  } catch {
    return jsonError("not_found", "Project not found", 404);
  }
  let object: { contentLength: number; contentType: string } | null;
  try {
    object = await headObject(key);
  } catch {
    return jsonError("verify_failed", "Could not verify the thumbnail", 502);
  }
  if (!object) {
    return jsonError("missing_object", "The thumbnail was not found. Try the upload again.", 404);
  }
  const contentType = object.contentType.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "image/jpeg" || object.contentLength <= 0 || object.contentLength > MAX_THUMB_BYTES) {
    return jsonError("invalid_body", "Thumbnail must be a JPEG under 200 KB.", 400);
  }
  try {
    await fetchMutation(api.projects.setThumbForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId: id as Id<"projects">,
      ...(parsed.data.durationMs === undefined ? {} : { durationMs: parsed.data.durationMs }),
    });
  } catch (error) {
    if (isInvalidConvexId(error) || convexErrorMessage(error) === "Project not found") {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("thumbnail_failed", "Could not save the thumbnail", 500);
  }
  return jsonOk({ projectId: id });
}
