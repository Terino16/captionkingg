export function formatDuration(durationMs: number | null | undefined): string | null {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) {
    return null;
  }
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatRelativeUploadDate(createdAtMs: number, nowMs: number): string {
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(nowMs)) {
    return "Uploaded";
  }
  const delta = Math.max(0, nowMs - createdAtMs);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (delta < minute) {
    return "Just now";
  }
  if (delta < hour) {
    const minutes = Math.floor(delta / minute);
    return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  }
  if (delta < day) {
    const hours = Math.floor(delta / hour);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  if (delta < 2 * day) {
    return "Yesterday";
  }
  if (delta < 7 * day) {
    const days = Math.floor(delta / day);
    return `${days} days ago`;
  }
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(createdAtMs));
}

export function formatProjectUsage(used: number, limit: number): string {
  const safeUsed = Number.isFinite(used) ? Math.max(0, Math.floor(used)) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  return `${safeUsed} of ${safeLimit} projects today`;
}
