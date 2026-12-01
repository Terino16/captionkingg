import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { createUploadUrl } from "@/lib/aws/s3";
import { isInvalidConvexId } from "@/lib/api/convexError";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { MAX_THUMB_BYTES } from "@/lib/projects/thumbnail";
import { thumbObjectKey } from "@/lib/uploads/request";

const bodySchema = z.object({
  sizeBytes: z.number().int().positive().max(MAX_THUMB_BYTES),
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_body", "Request body must be JSON", 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("invalid_body", "Thumbnail must be 200 KB or smaller.", 400);
  }
  try {
    const project = await fetchQuery(api.projects.getForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId: id as Id<"projects">,
    });
    if (!project) {
      return jsonError("not_found", "Project not found", 404);
    }
    const uploadUrl = await createUploadUrl({
      key: thumbObjectKey(userId, id),
      contentType: "image/jpeg",
      contentLength: parsed.data.sizeBytes,
    });
    return jsonOk({ uploadUrl });
  } catch (error) {
    if (isInvalidConvexId(error)) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("thumbnail_failed", "Could not prepare the thumbnail", 500);
  }
}
