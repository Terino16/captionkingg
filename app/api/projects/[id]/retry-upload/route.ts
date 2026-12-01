import { auth } from "@clerk/nextjs/server";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { createUploadUrl } from "@/lib/aws/s3";
import { convexErrorMessage, isInvalidConvexId } from "@/lib/api/convexError";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { checkUploadSize } from "@/lib/limits";
import {
  createProjectBody,
  extensionForContentType,
  sourceObjectKey,
} from "@/lib/uploads/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }
  const limited = await enforceRateLimit("projects:retry-upload", userId);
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
  const parsed = createProjectBody.safeParse(body);
  if (!parsed.success) {
    return jsonError("invalid_body", parsed.error.issues[0]?.message ?? "Invalid upload", 400);
  }
  const sizeCheck = checkUploadSize(parsed.data.sizeBytes);
  if (!sizeCheck.ok) {
    return jsonError(sizeCheck.code, sizeCheck.message, 400);
  }
  const extension = extensionForContentType(parsed.data.contentType);
  try {
    await fetchMutation(api.projects.prepareRetryUploadForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId: id as Id<"projects">,
      extension,
      sourceBytes: parsed.data.sizeBytes,
    });
    const uploadUrl = await createUploadUrl({
      key: sourceObjectKey(userId, id, extension),
      contentType: parsed.data.contentType,
    });
    return jsonOk({ uploadUrl });
  } catch (error) {
    if (isInvalidConvexId(error) || convexErrorMessage(error) === "Project not found") {
      return jsonError("not_found", "Project not found", 404);
    }
    if (convexErrorMessage(error) === "This project is not waiting for an upload") {
      return jsonError("conflict", "This project is not waiting for an upload", 409);
    }
    return jsonError("retry_failed", "Could not retry the upload", 500);
  }
}
