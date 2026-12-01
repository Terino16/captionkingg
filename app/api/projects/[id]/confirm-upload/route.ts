import { auth } from "@clerk/nextjs/server";
import { ConvexError } from "convex/values";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { headObject, createDownloadUrl } from "@/lib/aws/s3";
import { recordEvent } from "@/lib/analytics/record";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { startTranscription } from "@/lib/asr/startTranscription";
import { getInternalApiSecret } from "@/lib/env";
import {
  checkDailyTranscriptionLimit,
  checkVideoDuration,
  utcDayStartMs,
} from "@/lib/limits";
import { probeMediaWithFfprobe } from "@/lib/media/ffprobe";
import { confirmUploadBody, videoMetadata, type VideoMetadata } from "@/lib/media/metadata";
import {
  contentTypeForExtension,
  extensionFromObjectKey,
} from "@/lib/uploads/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:confirm-upload", userId);
  if (limited) {
    return limited;
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  const envSecret = getInternalApiSecret();
  let project: {
    status: string;
    sourceKey: string;
    sourceBytes: number | null;
    width: number | null;
    height: number | null;
    fps: number | null;
    durationMs: number | null;
  } | null;
  try {
    project = await fetchQuery(api.projects.getForServer, {
      serverSecret: envSecret,
      userId,
      projectId,
    });
  } catch (error) {
    if (isInvalidProjectId(error) || isNotFound(error)) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("confirm_failed", "Could not confirm the upload", 500);
  }

  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (project.status === "transcribing" || project.status === "ready") {
    return jsonOk({ projectId, status: project.status });
  }
  if (project.status !== "created" && project.status !== "uploaded") {
    return jsonError("conflict", "This project is not waiting for an upload", 409);
  }

  const extension = extensionFromObjectKey(project.sourceKey);
  if (!extension || project.sourceBytes === null) {
    return jsonError("invalid_project", "This project has no upload to confirm", 409);
  }

  let object: { contentLength: number; contentType: string } | null;
  try {
    object = await headObject(project.sourceKey);
  } catch {
    return jsonError("verify_failed", "Could not verify the upload", 502);
  }
  if (!object) {
    return jsonError(
      "missing_object",
      "The uploaded file was not found. Try the upload again.",
      404,
    );
  }

  const expectedType = contentTypeForExtension(extension);
  const actualType = object.contentType.split(";")[0]?.trim().toLowerCase();
  if (actualType !== expectedType) {
    return jsonError(
      "content_type_mismatch",
      "The uploaded file type does not match the file you selected.",
      409,
    );
  }
  if (object.contentLength !== project.sourceBytes) {
    return jsonError(
      "size_mismatch",
      "The uploaded file size does not match the file you selected.",
      409,
    );
  }

  const metadata = await readMetadata(request, project);
  if (metadata instanceof Response) {
    return metadata;
  }

  let maxDurationMs: number;
  try {
    const limits = await fetchQuery(api.billing.limitsForServer, {
      serverSecret: envSecret,
      userId,
      nowMs: Date.now(),
    });
    maxDurationMs = limits.maxDurationSec * 1000;
  } catch {
    return jsonError("confirm_failed", "Could not confirm the upload", 500);
  }
  const durationCheck = checkVideoDuration(metadata.durationMs, maxDurationMs);
  if (!durationCheck.ok) {
    return jsonError(durationCheck.code, durationCheck.message, 400);
  }

  const usage = await fetchQuery(api.events.getDailyUsageForUser, {
    serverSecret: envSecret,
    userId,
    dayStartMs: utcDayStartMs(),
  });
  const transcriptionLimit = checkDailyTranscriptionLimit(
    usage.transcriptionSecondsToday,
    metadata.durationMs / 1000,
  );
  if (!transcriptionLimit.ok) {
    return jsonError(transcriptionLimit.code, transcriptionLimit.message, 429);
  }

  try {
    await fetchMutation(api.projects.markUploaded, {
      serverSecret: envSecret,
      userId,
      projectId,
      width: metadata.width,
      height: metadata.height,
      fps: metadata.fps,
      durationMs: metadata.durationMs,
    });
    await recordEvent({
      name: "upload_confirmed",
      userId,
      props: { projectId, durationMs: metadata.durationMs },
    });
  } catch (error) {
    if (isInvalidProjectId(error) || isNotFound(error)) {
      return jsonError("not_found", "Project not found", 404);
    }
    const message = convexMessage(error);
    if (message === "This project is not waiting for an upload") {
      return jsonError("conflict", message, 409);
    }
    if (message === "Video dimensions are invalid" || message === "Video frame rate must be between 24 and 60" || message === "Video duration is invalid") {
      return jsonError("invalid_metadata", message, 400);
    }
    return jsonError("confirm_failed", "Could not confirm the upload", 500);
  }

  try {
    await startTranscription({
      userId,
      projectId,
      sourceKey: project.sourceKey,
      from: "uploaded",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start transcription";
    if (message === "Project not found") {
      return jsonError("not_found", message, 404);
    }
    return jsonError("transcribe_failed", message, 502);
  }

  return jsonOk({ projectId, status: "transcribing" as const });
}

async function readMetadata(
  request: Request,
  project: {
    width: number | null;
    height: number | null;
    fps: number | null;
    durationMs: number | null;
    sourceKey: string;
  },
): Promise<VideoMetadata | Response> {
  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      return jsonError("invalid_body", "Request body must be JSON", 400);
    }
  }
  const parsed = confirmUploadBody.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      "invalid_body",
      parsed.error.issues[0]?.message ?? "Invalid video metadata",
      400,
    );
  }
  if (parsed.data.metadata) {
    return parsed.data.metadata;
  }
  const stored = videoMetadata.safeParse({
    width: project.width,
    height: project.height,
    fps: project.fps,
    durationMs: project.durationMs,
  });
  if (stored.success) {
    return stored.data;
  }
  let probed: VideoMetadata | null = null;
  try {
    const sourceUrl = await createDownloadUrl(project.sourceKey);
    probed = await probeMediaWithFfprobe(sourceUrl);
  } catch {
    probed = null;
  }
  if (!probed) {
    return jsonError(
      "metadata_missing",
      "Could not read the video width, height, duration, and frame rate.",
      422,
    );
  }
  return probed;
}

function convexMessage(error: unknown): string {
  if (error instanceof ConvexError && isRecord(error.data) && typeof error.data.message === "string") {
    return error.data.message;
  }
  return "";
}

function isNotFound(error: unknown): boolean {
  return convexMessage(error) === "Project not found";
}

function isInvalidProjectId(error: unknown): boolean {
  return error instanceof Error && error.message.includes("ArgumentValidationError");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
