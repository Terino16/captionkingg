export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
export const MAX_VIDEO_DURATION_MS = 90 * 1000;
export const MAX_PROJECTS_PER_USER_PER_DAY = 10;
export const MAX_TRANSCRIPTION_MINUTES_PER_USER_PER_DAY = 30;
export const MAX_TRANSCRIPTION_SECONDS_PER_USER_PER_DAY =
  MAX_TRANSCRIPTION_MINUTES_PER_USER_PER_DAY * 60;
export const MAX_EXPORTS_PER_USER_PER_DAY = 10;
export const MAX_EXPORTS_PER_PROJECT_PER_DAY = 3;
export const MAX_ACTIVE_RENDERS_PER_USER = 1;
export const MAX_AUTO_EMPHASIS_PER_USER_PER_DAY = 30;

export type LimitErrorCode =
  | "size_exceeded"
  | "duration_exceeded"
  | "daily_project_limit"
  | "daily_transcription_limit"
  | "daily_export_limit"
  | "project_export_limit"
  | "daily_emphasis_limit"
  | "render_in_progress";

export type LimitCheckResult =
  | { ok: true }
  | { ok: false; code: LimitErrorCode; message: string };

export function checkUploadSize(bytes: number): LimitCheckResult {
  if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "size_exceeded",
      message: "Video must be 200 MB or smaller.",
    };
  }
  return { ok: true };
}

export function checkVideoDuration(
  durationMs: number,
  maxDurationMs: number = MAX_VIDEO_DURATION_MS,
): LimitCheckResult {
  const cap = Number.isFinite(maxDurationMs) && maxDurationMs > 0
    ? maxDurationMs
    : MAX_VIDEO_DURATION_MS;
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > cap) {
    return {
      ok: false,
      code: "duration_exceeded",
      message: `Video must be ${Math.round(cap / 1000)} seconds or shorter.`,
    };
  }
  return { ok: true };
}

export function checkDailyProjectLimit(createdToday: number): LimitCheckResult {
  if (createdToday >= MAX_PROJECTS_PER_USER_PER_DAY) {
    return {
      ok: false,
      code: "daily_project_limit",
      message: `Daily limit reached (${MAX_PROJECTS_PER_USER_PER_DAY} projects per day). Try again tomorrow.`,
    };
  }
  return { ok: true };
}

export function checkDailyTranscriptionLimit(
  secondsUsedToday: number,
  incomingSeconds: number,
): LimitCheckResult {
  const safeUsed = Math.max(0, secondsUsedToday);
  const safeIncoming = Math.max(0, incomingSeconds);
  if (safeUsed + safeIncoming > MAX_TRANSCRIPTION_SECONDS_PER_USER_PER_DAY) {
    return {
      ok: false,
      code: "daily_transcription_limit",
      message: `Daily transcription limit reached (${MAX_TRANSCRIPTION_MINUTES_PER_USER_PER_DAY} minutes per day). Try again tomorrow.`,
    };
  }
  return { ok: true };
}

export function checkDailyExportLimit(input: {
  userExportsToday: number;
  projectExportsToday: number;
  /** Plan cap. Defaults to the global user cap. */
  maxUserExportsPerDay?: number;
  /**
   * Per-project cap. Defaults to the global project cap.
   * Pass null to skip the project cap and enforce only the plan's daily total.
   */
  maxProjectExportsPerDay?: number | null;
}): LimitCheckResult {
  const maxProject =
    input.maxProjectExportsPerDay === undefined
      ? MAX_EXPORTS_PER_PROJECT_PER_DAY
      : input.maxProjectExportsPerDay;
  const maxUser = input.maxUserExportsPerDay ?? MAX_EXPORTS_PER_USER_PER_DAY;
  if (maxProject !== null && input.projectExportsToday >= maxProject) {
    return {
      ok: false,
      code: "project_export_limit",
      message: `This project has reached its daily export limit (${maxProject} per day).`,
    };
  }
  if (input.userExportsToday >= maxUser) {
    return {
      ok: false,
      code: "daily_export_limit",
      message: `Daily export limit reached (${maxUser} exports per day). Try again tomorrow.`,
    };
  }
  return { ok: true };
}

export function checkActiveRenderLimit(
  activeCount: number,
  maxActive: number = MAX_ACTIVE_RENDERS_PER_USER,
): LimitCheckResult {
  const cap = Number.isFinite(maxActive) && maxActive > 0
    ? maxActive
    : MAX_ACTIVE_RENDERS_PER_USER;
  if (activeCount >= cap) {
    return {
      ok: false,
      code: "render_in_progress",
      message:
        cap === 1
          ? "You already have an export in progress. Wait for it to finish before starting another."
          : `You already have ${cap} exports in progress. Wait for one to finish before starting another.`,
    };
  }
  return { ok: true };
}

export function checkDailyAutoEmphasisLimit(
  usedToday: number,
): LimitCheckResult {
  if (usedToday >= MAX_AUTO_EMPHASIS_PER_USER_PER_DAY) {
    return {
      ok: false,
      code: "daily_emphasis_limit",
      message: `Daily auto emphasis limit reached (${MAX_AUTO_EMPHASIS_PER_USER_PER_DAY} per day). Try again tomorrow.`,
    };
  }
  return { ok: true };
}

export function utcDayStartMs(nowMs: number = Date.now()): number {
  const date = new Date(nowMs);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
}

export function utcDayKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
