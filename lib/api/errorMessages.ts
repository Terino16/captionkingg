const FRIENDLY_BY_CODE: Record<string, string> = {
  unauthorized: "Please sign in to continue.",
  not_found: "We could not find what you requested.",
  rate_limited: "Too many requests right now. Please wait a moment and try again.",
  size_exceeded: "Video must be 200 MB or smaller.",
  duration_exceeded: "Video must be 90 seconds or shorter.",
  daily_project_limit: "You have reached your daily project limit. Try again tomorrow.",
  daily_transcription_limit:
    "You have reached your daily transcription limit. Try again tomorrow.",
  daily_export_limit: "You have reached your daily export limit. Try again tomorrow.",
  project_export_limit:
    "This project has reached its daily export limit. Try again tomorrow.",
  daily_emphasis_limit:
    "You have reached your daily auto emphasis limit. Try again tomorrow.",
  render_in_progress:
    "Another export is already running. Wait for it to finish before starting a new one.",
  stale_revision:
    "This project was updated in another session. Reload to get the latest version.",
  missing_object: "The uploaded file was not found in storage. Please upload it again.",
  content_type_mismatch:
    "The uploaded file type does not match the video you selected.",
  size_mismatch: "The uploaded file size does not match the video you selected.",
  metadata_missing:
    "We could not read the video dimensions or duration. Try exporting it as an H.264 MP4 and uploading again.",
  transcribe_failed: "Transcription could not start. Click Retry to try again.",
  render_start_failed: "Export could not start. Click Retry to try again.",
  NO_CREDITS: "You do not have enough credits for this export.",
  DURATION_LIMIT: "This video is longer than your plan allows.",
  DAILY_LIMIT: "You have reached your daily export limit.",
  ACTIVE_RENDER_LIMIT: "You already have the maximum number of exports running.",
  render_progress_failed: "Could not check export progress. We will keep trying.",
  presign_output_failed: "Could not prepare the download link. Please try again.",
};

export function friendlyErrorMessage(
  payload: unknown,
  fallback: string,
): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "ok" in payload &&
    payload.ok === false &&
    "error" in payload &&
    typeof payload.error === "object" &&
    payload.error !== null
  ) {
    const err = payload.error as Record<string, unknown>;
    const code = typeof err.code === "string" ? err.code : null;
    const message = typeof err.message === "string" ? err.message : null;
    if (code === "rate_limited") {
      const retry =
        typeof err.retryAfterSeconds === "number"
          ? ` Try again in ${err.retryAfterSeconds}s.`
          : "";
      return `Too many requests right now.${retry}`;
    }
    if (message && message.trim().length > 0) {
      return message;
    }
    if (code && code in FRIENDLY_BY_CODE) {
      return FRIENDLY_BY_CODE[code] ?? fallback;
    }
  }
  return fallback;
}
