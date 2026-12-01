import { z } from "zod";
import { MAX_UPLOAD_BYTES } from "../limits";
import { titleFromFilename } from "../projects/title";

export { titleFromFilename };

export { MAX_UPLOAD_BYTES };

export const uploadContentType = z.enum(["video/mp4", "video/quicktime"]);

export type UploadContentType = z.infer<typeof uploadContentType>;

export const uploadExtension = z.enum(["mp4", "mov"]);

export type UploadExtension = z.infer<typeof uploadExtension>;

const pathSegment = /^[A-Za-z0-9_-]+$/;

export const createProjectBody = z
  .object({
    filename: z.string().trim().min(1).max(200),
    contentType: uploadContentType,
    sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  })
  .superRefine((value, ctx) => {
    const extension = filenameExtension(value.filename);
    if (extension !== extensionForContentType(value.contentType)) {
      ctx.addIssue({
        code: "custom",
        message: "File extension does not match the content type",
        path: ["filename"],
      });
    }
  });

export type CreateProjectBody = z.infer<typeof createProjectBody>;

export function extensionForContentType(contentType: UploadContentType): UploadExtension {
  return contentType === "video/mp4" ? "mp4" : "mov";
}

export function contentTypeForExtension(extension: UploadExtension): UploadContentType {
  return extension === "mp4" ? "video/mp4" : "video/quicktime";
}

export function sourceObjectKey(
  userId: string,
  projectId: string,
  extension: UploadExtension,
): string {
  if (!pathSegment.test(userId) || !pathSegment.test(projectId)) {
    throw new Error("User id and project id must be a single path segment");
  }
  return `u/${userId}/${projectId}/orig.${extension}`;
}

export function extensionFromObjectKey(key: string): UploadExtension | null {
  if (key.endsWith("/orig.mp4")) {
    return "mp4";
  }
  if (key.endsWith("/orig.mov")) {
    return "mov";
  }
  return null;
}

export function thumbObjectKey(userId: string, projectId: string): string {
  return `${projectStoragePrefix(userId, projectId)}thumb.jpg`;
}

export function projectStoragePrefix(userId: string, projectId: string): string {
  if (!pathSegment.test(userId) || !pathSegment.test(projectId)) {
    throw new Error("User id and project id must be a single path segment");
  }
  return `u/${userId}/${projectId}/`;
}

function filenameExtension(filename: string): string | null {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) {
    return null;
  }
  return base.slice(dot + 1).toLowerCase();
}
