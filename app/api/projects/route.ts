import { auth } from "@clerk/nextjs/server";
import { ConvexError } from "convex/values";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { recordEvent } from "@/lib/analytics/record";
import { createUploadUrl } from "@/lib/aws/s3";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import {
  checkDailyProjectLimit,
  checkUploadSize,
  utcDayStartMs,
} from "@/lib/limits";
import {
  createProjectBody,
  extensionForContentType,
  titleFromFilename,
} from "@/lib/uploads/request";

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:create", userId);
  if (limited) {
    return limited;
  }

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

  const serverSecret = getInternalApiSecret();
  try {
    const usage = await fetchQuery(api.events.getDailyUsageForUser, {
      serverSecret,
      userId,
      dayStartMs: utcDayStartMs(),
    });
    const projectLimit = checkDailyProjectLimit(usage.projectsCreatedToday);
    if (!projectLimit.ok) {
      return jsonError(projectLimit.code, projectLimit.message, 429);
    }

    const extension = extensionForContentType(parsed.data.contentType);
    const created = await fetchMutation(api.projects.createForServer, {
      serverSecret,
      userId,
      title: titleFromFilename(parsed.data.filename),
      extension,
      sourceBytes: parsed.data.sizeBytes,
    });
    const uploadUrl = await createUploadUrl({
      key: created.key,
      contentType: parsed.data.contentType,
    });
    await recordEvent({
      name: "project_created",
      userId,
      props: { projectId: created.projectId },
    });
    return jsonOk({
      projectId: created.projectId,
      uploadUrl,
      key: created.key,
    });
  } catch (error) {
    const message = failureText(error);
    if (message === "Unauthorized") {
      return jsonError("unauthorized", "Could not authorize the project write", 401);
    }
    if (message.includes("path segment")) {
      return jsonError("invalid_key", "Could not build a storage key for this account", 500);
    }
    return jsonError("create_failed", "Could not create the project", 500);
  }
}

function failureText(error: unknown): string {
  if (error instanceof ConvexError && isRecord(error.data) && typeof error.data.message === "string") {
    return error.data.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
