import { friendlyErrorMessage } from "@/lib/api/errorMessages";
import type { VideoMetadata } from "@/lib/media/metadata";
import type { UploadContentType } from "@/lib/uploads/request";

export async function createProjectUpload(input: {
  filename: string;
  contentType: UploadContentType;
  sizeBytes: number;
}): Promise<{ projectId: string; uploadUrl: string }> {
  const response = await fetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload) || !isUploadTicket(payload.data)) {
    throw new Error(errorMessage(payload, "Could not start the upload"));
  }
  return { projectId: payload.data.projectId, uploadUrl: payload.data.uploadUrl };
}

export async function requestRetryUpload(input: {
  projectId: string;
  filename: string;
  contentType: UploadContentType;
  sizeBytes: number;
}): Promise<string> {
  const response = await fetch(`/api/projects/${input.projectId}/retry-upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
    }),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload) || !isUploadUrl(payload.data)) {
    throw new Error(errorMessage(payload, "Could not retry the upload"));
  }
  return payload.data.uploadUrl;
}

export async function confirmProjectUpload(
  projectId: string,
  metadata: VideoMetadata | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const response = await fetch(`/api/projects/${projectId}/confirm-upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata ? { metadata } : {}),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload)) {
    return { ok: false, message: errorMessage(payload, "Could not confirm the upload") };
  }
  return { ok: true };
}

export async function requestThumbnailUpload(projectId: string, sizeBytes: number): Promise<string> {
  const response = await fetch(`/api/projects/${projectId}/thumbnail`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sizeBytes }),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload) || !isUploadUrl(payload.data)) {
    throw new Error(errorMessage(payload, "Could not prepare the thumbnail"));
  }
  return payload.data.uploadUrl;
}

export async function confirmThumbnail(projectId: string, durationMs: number): Promise<void> {
  const response = await fetch(`/api/projects/${projectId}/thumbnail/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ durationMs }),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload)) {
    throw new Error(errorMessage(payload, "Could not save the thumbnail"));
  }
}

export async function fetchSourceUrl(projectId: string): Promise<string> {
  const response = await fetch(`/api/projects/${projectId}/source-url`);
  const payload: unknown = await response.json();
  if (!isOk(payload) || !isSourceUrl(payload.data)) {
    throw new Error(errorMessage(payload, "Could not load a preview of this video"));
  }
  return payload.data.url;
}

export async function fetchThumbnailUrls(
  projectIds: readonly string[],
): Promise<Record<string, string>> {
  if (projectIds.length === 0) {
    return {};
  }
  const response = await fetch("/api/projects/thumbnail-urls", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectIds }),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload) || !isUrlMap(payload.data)) {
    return {};
  }
  return payload.data.urls;
}

export async function renameProject(projectId: string, title: string): Promise<void> {
  const response = await fetch(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  const payload: unknown = await response.json();
  if (!isOk(payload)) {
    throw new Error(errorMessage(payload, "Could not rename the project"));
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const response = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
  const payload: unknown = await response.json();
  if (!isOk(payload)) {
    throw new Error(errorMessage(payload, "Could not delete the project"));
  }
}

export async function retryTranscription(projectId: string): Promise<void> {
  const response = await fetch(`/api/projects/${projectId}/retry`, { method: "POST" });
  const payload: unknown = await response.json();
  if (!isOk(payload)) {
    throw new Error(errorMessage(payload, "Could not retry transcription"));
  }
}

function isOk(payload: unknown): payload is { ok: true; data: unknown } {
  return isRecord(payload) && payload.ok === true && "data" in payload;
}

function isUploadTicket(value: unknown): value is { projectId: string; uploadUrl: string } {
  return isRecord(value) && typeof value.projectId === "string" && typeof value.uploadUrl === "string";
}

function isSourceUrl(value: unknown): value is { url: string } {
  return isRecord(value) && typeof value.url === "string";
}

function isUploadUrl(value: unknown): value is { uploadUrl: string } {
  return isRecord(value) && typeof value.uploadUrl === "string";
}

function isUrlMap(value: unknown): value is { urls: Record<string, string> } {
  if (!isRecord(value) || !isRecord(value.urls)) {
    return false;
  }
  return Object.values(value.urls).every((url) => typeof url === "string");
}

function errorMessage(payload: unknown, fallback: string): string {
  return friendlyErrorMessage(payload, fallback);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
