import { describe, expect, it } from "vitest";
import {
  aggregateCosts,
  ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR,
  sanitizeEventProps,
  transcriptionCostUsd,
} from "@/lib/analytics/costs";
import { friendlyErrorMessage } from "@/lib/api/errorMessages";
import {
  checkActiveRenderLimit,
  checkDailyExportLimit,
  checkDailyProjectLimit,
  checkDailyTranscriptionLimit,
  checkUploadSize,
  checkVideoDuration,
  MAX_EXPORTS_PER_PROJECT_PER_DAY,
  MAX_EXPORTS_PER_USER_PER_DAY,
  MAX_PROJECTS_PER_USER_PER_DAY,
  MAX_TRANSCRIPTION_SECONDS_PER_USER_PER_DAY,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_MS,
  utcDayKey,
  utcDayStartMs,
} from "@/lib/limits";
import {
  computeRateLimitWindow,
  evaluateRateLimit,
  RATE_LIMIT_POLICIES,
  rateLimitKey,
} from "@/lib/rateLimit";

describe("limits", () => {
  it("enforces upload size and video duration limits from PRD", () => {
    expect(checkUploadSize(MAX_UPLOAD_BYTES)).toEqual({ ok: true });
    expect(checkUploadSize(MAX_UPLOAD_BYTES + 1).ok).toBe(false);
    expect(checkUploadSize(0).ok).toBe(false);

    expect(checkVideoDuration(MAX_VIDEO_DURATION_MS)).toEqual({ ok: true });
    const overDuration = checkVideoDuration(MAX_VIDEO_DURATION_MS + 1);
    expect(overDuration.ok).toBe(false);
    if (!overDuration.ok) {
      expect(overDuration.code).toBe("duration_exceeded");
    }
  });

  it("enforces daily project, transcription, export, and active render limits", () => {
    expect(checkDailyProjectLimit(MAX_PROJECTS_PER_USER_PER_DAY - 1)).toEqual({
      ok: true,
    });
    expect(checkDailyProjectLimit(MAX_PROJECTS_PER_USER_PER_DAY).ok).toBe(
      false,
    );

    expect(
      checkDailyTranscriptionLimit(
        MAX_TRANSCRIPTION_SECONDS_PER_USER_PER_DAY - 60,
        60,
      ),
    ).toEqual({ ok: true });
    expect(
      checkDailyTranscriptionLimit(
        MAX_TRANSCRIPTION_SECONDS_PER_USER_PER_DAY - 30,
        45,
      ).ok,
    ).toBe(false);

    expect(
      checkDailyExportLimit({ userExportsToday: 2, projectExportsToday: 2 }),
    ).toEqual({ ok: true });
    const projectCap = checkDailyExportLimit({
      userExportsToday: 3,
      projectExportsToday: MAX_EXPORTS_PER_PROJECT_PER_DAY,
    });
    expect(projectCap.ok).toBe(false);
    if (!projectCap.ok) {
      expect(projectCap.code).toBe("project_export_limit");
    }

    const userCap = checkDailyExportLimit({
      userExportsToday: MAX_EXPORTS_PER_USER_PER_DAY,
      projectExportsToday: 0,
    });
    expect(userCap.ok).toBe(false);
    if (!userCap.ok) {
      expect(userCap.code).toBe("daily_export_limit");
    }

    expect(checkActiveRenderLimit(0)).toEqual({ ok: true });
    expect(checkActiveRenderLimit(1).ok).toBe(false);
  });

  it("computes UTC day start and key consistently", () => {
    const ts = Date.UTC(2026, 10, 25, 14, 30, 0);
    expect(utcDayStartMs(ts)).toBe(Date.UTC(2026, 10, 25, 0, 0, 0));
    expect(utcDayKey(ts)).toBe("2026-11-25");
  });
});

describe("rate limiting", () => {
  it("calculates fixed windows, retryAfterSeconds, and generous timeline limit", () => {
    const policy = RATE_LIMIT_POLICIES["projects:timeline"];
    expect(policy.maxRequests).toBeGreaterThanOrEqual(100);

    const win = computeRateLimitWindow(65_000, 60_000);
    expect(win.windowStartMs).toBe(60_000);
    expect(win.retryAfterSeconds).toBe(55);

    expect(rateLimitKey("projects:render", "user_1", 60_000)).toBe(
      "projects:render:user_1:60000",
    );

    const allowed = evaluateRateLimit({
      currentCount: 0,
      policy: { maxRequests: 5, windowMs: 60_000 },
      nowMs: 65_000,
    });
    expect(allowed).toEqual({
      allowed: true,
      remaining: 4,
      windowStartMs: 60_000,
    });

    const blocked = evaluateRateLimit({
      currentCount: 5,
      policy: { maxRequests: 5, windowMs: 60_000 },
      nowMs: 65_000,
    });
    expect(blocked).toEqual({
      allowed: false,
      retryAfterSeconds: 55,
      windowStartMs: 60_000,
    });
  });
});

describe("analytics and cost calculation", () => {
  it("computes AssemblyAI Universal-2 transcription cost and aggregates by day and user", () => {
    expect(transcriptionCostUsd(3600)).toBeCloseTo(
      ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR,
      6,
    );
    expect(transcriptionCostUsd(0)).toBe(0);
    expect(transcriptionCostUsd(-10)).toBe(0);

    const day1 = Date.UTC(2026, 10, 24, 12, 0, 0);
    const day2 = Date.UTC(2026, 10, 25, 9, 0, 0);

    const summary = aggregateCosts([
      {
        name: "transcription_done",
        userId: "user_a",
        props: { seconds: 1800 },
        createdAt: day1,
      },
      {
        name: "export_done",
        userId: "user_a",
        props: { renderMs: 12000, costUsd: 0.01 },
        createdAt: day1,
      },
      {
        name: "export_failed",
        userId: "user_b",
        props: { errorCode: "lambda_error" },
        createdAt: day2,
      },
      {
        name: "transcription_done",
        userId: "user_b",
        props: { seconds: 600 },
        createdAt: day2,
      },
    ]);

    expect(summary.totals.transcriptionSeconds).toBe(2400);
    expect(summary.totals.transcriptionCostUsd).toBeCloseTo(0.1, 6);
    expect(summary.totals.lambdaCostUsd).toBeCloseTo(0.01, 6);
    expect(summary.totals.totalCostUsd).toBeCloseTo(0.11, 6);
    expect(summary.totals.exportsDone).toBe(1);
    expect(summary.totals.exportsFailed).toBe(1);

    expect(summary.byDay.map((d) => d.day)).toEqual([
      "2026-11-25",
      "2026-11-24",
    ]);
    expect(summary.byUser[0]?.userId).toBe("user_a");
    expect(summary.byUser[1]?.userId).toBe("user_b");
  });

  it("sanitizes event props to block URLs, secrets, and transcript text", () => {
    const clean = sanitizeEventProps({
      projectId: "proj_1",
      seconds: 42.5,
      transcript: "should be stripped",
      signedUrl: "https://bucket.s3.amazonaws.com/secret?sig=1",
      errorCode: "https://should-be-stripped.example.com",
      costUsd: 0.004,
    });
    expect(clean).toEqual({
      projectId: "proj_1",
      seconds: 42.5,
      costUsd: 0.004,
    });
  });

  it("formats friendly messages including rate limit retry countdown", () => {
    expect(
      friendlyErrorMessage(
        {
          ok: false,
          error: {
            code: "rate_limited",
            message: "Too many requests",
            retryAfterSeconds: 18,
          },
        },
        "Fallback",
      ),
    ).toBe("Too many requests right now. Try again in 18s.");
  });
});
