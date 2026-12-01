export const STUCK_AFTER_MS = 10 * 60 * 1000;

export type StoredProjectStatus =
  | "created"
  | "uploading"
  | "uploaded"
  | "transcribing"
  | "ready"
  | "failed";

export type DisplayKind =
  | "uploading"
  | "transcribing"
  | "ready"
  | "exported"
  | "failed"
  | "stuck";

export type DisplayStatus = {
  kind: DisplayKind;
  percent: number | null;
  reason: string | null;
};

const FALLBACK_FAILURE = "Something went wrong. You can try again.";

export function humanFailureReason(error: string | null | undefined): string {
  if (!error) {
    return FALLBACK_FAILURE;
  }
  const cleaned = error
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0 || looksLikeStoragePath(cleaned)) {
    return FALLBACK_FAILURE;
  }
  return cleaned.slice(0, 140);
}

export function mapProjectStatus(input: {
  status: StoredProjectStatus;
  createdAtMs: number;
  nowMs: number;
  hasExport: boolean;
  uploadPercent?: number | null;
  uploadFailed?: boolean;
  error?: string | null;
}): DisplayStatus {
  if (input.status === "failed") {
    return {
      kind: "failed",
      percent: null,
      reason: humanFailureReason(input.error),
    };
  }
  if (input.status === "transcribing") {
    return { kind: "transcribing", percent: null, reason: null };
  }
  if (input.status === "ready") {
    return {
      kind: input.hasExport ? "exported" : "ready",
      percent: null,
      reason: null,
    };
  }

  const waitingForUpload =
    input.status === "created" || input.status === "uploading" || input.status === "uploaded";
  if (!waitingForUpload) {
    return { kind: "uploading", percent: null, reason: null };
  }

  if (input.uploadFailed) {
    return { kind: "stuck", percent: null, reason: null };
  }

  const percent = livePercent(input.uploadPercent);
  if (percent !== null) {
    return { kind: "uploading", percent, reason: null };
  }

  const stalled =
    (input.status === "created" || input.status === "uploaded") &&
    Number.isFinite(input.nowMs) &&
    Number.isFinite(input.createdAtMs) &&
    input.nowMs - input.createdAtMs > STUCK_AFTER_MS;
  if (stalled) {
    return { kind: "stuck", percent: null, reason: null };
  }

  return { kind: "uploading", percent: null, reason: null };
}

export function statusLabel(status: DisplayStatus): string {
  switch (status.kind) {
    case "uploading":
      return status.percent === null ? "Uploading" : `Uploading ${status.percent}%`;
    case "transcribing":
      return "Transcribing";
    case "ready":
      return "Ready";
    case "exported":
      return "Exported";
    case "failed":
      return "Failed";
    case "stuck":
      return "Upload did not finish";
  }
}

export function canOpenEditor(status: DisplayStatus): boolean {
  return status.kind === "ready" || status.kind === "exported";
}

function livePercent(percent: number | null | undefined): number | null {
  if (typeof percent !== "number" || !Number.isFinite(percent)) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round(percent)));
}

function looksLikeStoragePath(value: string): boolean {
  return /(?:^|\s)(?:u\/|s3:\/\/)/i.test(value) || /orig\.(?:mp4|mov)|thumb\.jpg/i.test(value);
}
