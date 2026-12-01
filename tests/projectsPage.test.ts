import { describe, expect, it } from "vitest";
import { authorizeDelete, authorizeRename } from "@/lib/projects/access";
import { formatDuration } from "@/lib/projects/format";
import { mapProjectStatus, STUCK_AFTER_MS, statusLabel } from "@/lib/projects/status";
import { projectTitleSchema, titleFromFilename } from "@/lib/projects/title";
import { projectsCreatedOnDay } from "@/lib/projects/usage";
import { projectStoragePrefix, thumbObjectKey } from "@/lib/uploads/request";

const MINUTE = 60_000;

describe("titleFromFilename", () => {
  it("drops the extension and turns underscores into spaces", () => {
    expect(titleFromFilename("my_cool_video.mp4")).toBe("my cool video");
    expect(titleFromFilename("my_cool_video.mov")).toBe("my cool video");
  });

  it("keeps a trailing copy suffix", () => {
    expect(titleFromFilename("my_cool_video (1).mp4")).toBe("my cool video (1)");
    expect(titleFromFilename("my_cool_video_(1).mov")).toBe("my cool video (1)");
  });

  it("ignores directories and falls back when the name is empty", () => {
    expect(titleFromFilename("C:\\clips\\reel.mp4")).toBe("reel");
    expect(titleFromFilename(".mp4")).toBe("Untitled");
    expect(titleFromFilename("___.mov")).toBe("Untitled");
  });

  it("caps the title at 80 characters", () => {
    const long = `${"a".repeat(90)}.mp4`;
    expect(titleFromFilename(long)).toHaveLength(80);
    expect(projectTitleSchema.safeParse("a").success).toBe(true);
    expect(projectTitleSchema.safeParse("a".repeat(80)).success).toBe(true);
    expect(projectTitleSchema.safeParse("").success).toBe(false);
    expect(projectTitleSchema.safeParse("a".repeat(81)).success).toBe(false);
    expect(projectTitleSchema.safeParse("   ").success).toBe(false);
  });
});

describe("mapProjectStatus", () => {
  const now = 1_700_000_000_000;

  it("maps fresh upload statuses to Uploading", () => {
    for (const status of ["created", "uploading", "uploaded"] as const) {
      const display = mapProjectStatus({
        status,
        createdAtMs: now - MINUTE,
        nowMs: now,
        hasExport: false,
      });
      expect(display.kind).toBe("uploading");
      expect(statusLabel(display)).toBe("Uploading");
    }
  });

  it("shows a percent while an upload is in progress", () => {
    const display = mapProjectStatus({
      status: "created",
      createdAtMs: now - 11 * MINUTE,
      nowMs: now,
      hasExport: false,
      uploadPercent: 64,
    });
    expect(statusLabel(display)).toBe("Uploading 64%");
  });

  it("marks created or uploaded projects with no progress after 10 minutes as stuck", () => {
    expect(
      mapProjectStatus({
        status: "created",
        createdAtMs: now - STUCK_AFTER_MS,
        nowMs: now,
        hasExport: false,
      }).kind,
    ).toBe("uploading");
    expect(
      mapProjectStatus({
        status: "created",
        createdAtMs: now - STUCK_AFTER_MS - 1,
        nowMs: now,
        hasExport: false,
      }).kind,
    ).toBe("stuck");
    expect(
      mapProjectStatus({
        status: "uploaded",
        createdAtMs: now - 11 * MINUTE,
        nowMs: now,
        hasExport: false,
      }).kind,
    ).toBe("stuck");
    expect(
      statusLabel(
        mapProjectStatus({
          status: "uploaded",
          createdAtMs: now - 11 * MINUTE,
          nowMs: now,
          hasExport: false,
        }),
      ),
    ).toBe("Upload did not finish");
  });

  it("does not treat an old internal uploading status as stuck", () => {
    expect(
      mapProjectStatus({
        status: "uploading",
        createdAtMs: now - 30 * MINUTE,
        nowMs: now,
        hasExport: false,
      }).kind,
    ).toBe("uploading");
  });

  it("treats a failed local upload as stuck immediately", () => {
    expect(
      mapProjectStatus({
        status: "created",
        createdAtMs: now,
        nowMs: now,
        hasExport: false,
        uploadFailed: true,
      }).kind,
    ).toBe("stuck");
  });

  it("maps transcribing, ready, exported, and failed", () => {
    expect(
      mapProjectStatus({
        status: "transcribing",
        createdAtMs: now,
        nowMs: now,
        hasExport: true,
      }).kind,
    ).toBe("transcribing");
    expect(
      mapProjectStatus({
        status: "ready",
        createdAtMs: now,
        nowMs: now,
        hasExport: false,
      }).kind,
    ).toBe("ready");
    expect(
      mapProjectStatus({
        status: "ready",
        createdAtMs: now,
        nowMs: now,
        hasExport: true,
      }).kind,
    ).toBe("exported");
    const failed = mapProjectStatus({
      status: "failed",
      createdAtMs: now,
      nowMs: now,
      hasExport: true,
      error: "Transcription could not finish.",
    });
    expect(failed.kind).toBe("failed");
    expect(failed.reason).toBe("Transcription could not finish.");
    expect(
      mapProjectStatus({
        status: "failed",
        createdAtMs: now,
        nowMs: now,
        hasExport: false,
        error: "missing object u/user/project/orig.mp4",
      }).reason,
    ).toBe("Something went wrong. You can try again.");
  });
});

describe("formatDuration", () => {
  it("formats milliseconds as m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(5_000)).toBe("0:05");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(90_000)).toBe("1:30");
    expect(formatDuration(59_999)).toBe("0:59");
  });

  it("returns null for missing or invalid durations", () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(undefined)).toBeNull();
    expect(formatDuration(-1)).toBeNull();
    expect(formatDuration(Number.NaN)).toBeNull();
  });
});

describe("project delete and rename authorization", () => {
  const owner = { userId: "user_a" };
  const other = { userId: "user_b" };

  it("refuses a non-owner for both delete and rename", () => {
    expect(authorizeDelete(owner, "user_b")).toEqual({ ok: false, code: "not_found" });
    expect(authorizeRename(owner, "user_b")).toEqual({ ok: false, code: "not_found" });
    expect(authorizeDelete(other, "user_a").ok).toBe(false);
    expect(authorizeRename(other, "user_a").ok).toBe(false);
  });

  it("refuses a missing or already deleted project", () => {
    expect(authorizeDelete(null, "user_a")).toEqual({ ok: false, code: "not_found" });
    expect(authorizeRename(null, "user_a")).toEqual({ ok: false, code: "not_found" });
    expect(authorizeDelete({ userId: "user_a", deletedAt: 10 }, "user_a").ok).toBe(false);
    expect(authorizeRename({ userId: "user_a", deletedAt: 10 }, "user_a").ok).toBe(false);
  });

  it("allows the owner", () => {
    expect(authorizeDelete(owner, "user_a")).toEqual({ ok: true });
    expect(authorizeRename(owner, "user_a")).toEqual({ ok: true });
  });

  it("still counts a soft-deleted project toward the daily limit", () => {
    const dayStart = 1_000;
    const yesterday = 500;
    const deletedToday = 1_500;
    const keptToday = 2_000;
    expect(projectsCreatedOnDay([yesterday, deletedToday, keptToday], dayStart)).toBe(2);
  });
});

describe("thumbnail object key", () => {
  it("stores the thumbnail under the project prefix", () => {
    expect(projectStoragePrefix("user_123", "project_456")).toBe("u/user_123/project_456/");
    expect(thumbObjectKey("user_123", "project_456")).toBe("u/user_123/project_456/thumb.jpg");
  });

  it("rejects a path segment that could escape the prefix", () => {
    expect(() => thumbObjectKey("user/1", "project_456")).toThrow(/path segment/);
    expect(() => projectStoragePrefix("user_123", "../secret")).toThrow(/path segment/);
  });
});
