import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  contentTypeForExtension,
  createProjectBody,
  extensionFromObjectKey,
  sourceObjectKey,
} from "@/lib/uploads/request";

const mp4 = {
  filename: "reel.mp4",
  contentType: "video/mp4",
  sizeBytes: 1024,
} as const;

describe("createProjectBody", () => {
  it("accepts an mp4 and a mov at the 200 MB limit", () => {
    expect(createProjectBody.parse(mp4)).toEqual(mp4);
    expect(
      createProjectBody.parse({
        filename: "clip.mov",
        contentType: "video/quicktime",
        sizeBytes: MAX_UPLOAD_BYTES,
      }).contentType,
    ).toBe("video/quicktime");
  });

  it("rejects other types, oversized files, and a mismatched extension", () => {
    expect(
      createProjectBody.safeParse({ ...mp4, contentType: "video/webm" }).success,
    ).toBe(false);
    expect(
      createProjectBody.safeParse({ ...mp4, sizeBytes: MAX_UPLOAD_BYTES + 1 }).success,
    ).toBe(false);
    expect(createProjectBody.safeParse({ ...mp4, sizeBytes: 0 }).success).toBe(false);
    expect(createProjectBody.safeParse({ ...mp4, sizeBytes: 1.5 }).success).toBe(false);
    expect(
      createProjectBody.safeParse({
        filename: "reel.mov",
        contentType: "video/mp4",
        sizeBytes: 1024,
      }).success,
    ).toBe(false);
    expect(createProjectBody.safeParse({ ...mp4, filename: "   " }).success).toBe(false);
  });
});

describe("sourceObjectKey", () => {
  it("builds the original object key from the user, project, and extension", () => {
    expect(sourceObjectKey("user_123", "project_456", "mp4")).toBe(
      "u/user_123/project_456/orig.mp4",
    );
    expect(sourceObjectKey("user_123", "project_456", "mov")).toBe(
      "u/user_123/project_456/orig.mov",
    );
  });

  it("rejects a path segment that could escape the prefix", () => {
    expect(() => sourceObjectKey("user/1", "project_456", "mp4")).toThrow(
      /path segment/,
    );
    expect(() => sourceObjectKey("user_123", "../secret", "mov")).toThrow(
      /path segment/,
    );
  });

  it("reads the extension back from a key", () => {
    const key = sourceObjectKey("user_123", "project_456", "mov");
    expect(extensionFromObjectKey(key)).toBe("mov");
    expect(contentTypeForExtension("mov")).toBe("video/quicktime");
    expect(extensionFromObjectKey("u/user_123/project_456/orig.mp4")).toBe("mp4");
    expect(extensionFromObjectKey("u/user_123/project_456/other.mp4")).toBeNull();
  });
});
