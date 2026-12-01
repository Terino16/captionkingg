import { utcDayKey } from "../limits";

/**
 * AssemblyAI Universal-2 pre-recorded speech-to-text list rate ($0.15 / audio hour).
 */
export const ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR = 0.15;
export const ASSEMBLYAI_UNIVERSAL_2_USD_PER_SECOND =
  ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR / 3600;

export type AnalyticsEventName =
  | "project_created"
  | "upload_confirmed"
  | "transcription_started"
  | "transcription_done"
  | "project_ready"
  | "export_started"
  | "export_done"
  | "export_failed"
  | "auto_emphasis_run";

export type StoredCostEvent = {
  name: AnalyticsEventName;
  userId: string;
  props: Record<string, unknown>;
  createdAt: number;
};

export type CostBucket = {
  transcriptionSeconds: number;
  transcriptionCostUsd: number;
  lambdaCostUsd: number;
  totalCostUsd: number;
  exportsDone: number;
  exportsFailed: number;
};

export type CostSummary = {
  totals: CostBucket;
  byDay: Array<{ day: string } & CostBucket>;
  byUser: Array<{ userId: string } & CostBucket>;
};

const ALLOWED_PROP_KEYS = new Set([
  "projectId",
  "renderId",
  "seconds",
  "durationMs",
  "renderMs",
  "costUsd",
  "outputSizeBytes",
  "errorCode",
  "wordCount",
  "lineCount",
  "method",
  "pickCount",
]);

export function transcriptionCostUsd(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 0;
  }
  return seconds * ASSEMBLYAI_UNIVERSAL_2_USD_PER_SECOND;
}

/**
 * Strips any unexpected keys, URLs, or long strings so secrets, signed URLs,
 * and transcript text can never be stored in analytics event props.
 */
export function sanitizeEventProps(
  raw: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_PROP_KEYS.has(key)) {
      continue;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "string") {
      const trimmed = value.trim();
      if (
        trimmed.length > 0 &&
        trimmed.length <= 120 &&
        !/^https?:\/\//i.test(trimmed)
      ) {
        out[key] = trimmed;
      }
    }
  }
  return out;
}

function emptyBucket(): CostBucket {
  return {
    transcriptionSeconds: 0,
    transcriptionCostUsd: 0,
    lambdaCostUsd: 0,
    totalCostUsd: 0,
    exportsDone: 0,
    exportsFailed: 0,
  };
}

function addToBucket(bucket: CostBucket, event: StoredCostEvent): void {
  if (event.name === "transcription_done") {
    const seconds =
      typeof event.props.seconds === "number" &&
      Number.isFinite(event.props.seconds) &&
      event.props.seconds > 0
        ? event.props.seconds
        : 0;
    const cost = transcriptionCostUsd(seconds);
    bucket.transcriptionSeconds += seconds;
    bucket.transcriptionCostUsd += cost;
    bucket.totalCostUsd += cost;
  } else if (event.name === "export_done") {
    const cost =
      typeof event.props.costUsd === "number" &&
      Number.isFinite(event.props.costUsd) &&
      event.props.costUsd > 0
        ? event.props.costUsd
        : 0;
    bucket.exportsDone += 1;
    bucket.lambdaCostUsd += cost;
    bucket.totalCostUsd += cost;
  } else if (event.name === "export_failed") {
    bucket.exportsFailed += 1;
  }
}

export function aggregateCosts(events: readonly StoredCostEvent[]): CostSummary {
  const totals = emptyBucket();
  const dayMap = new Map<string, CostBucket>();
  const userMap = new Map<string, CostBucket>();

  for (const event of events) {
    addToBucket(totals, event);

    const day = utcDayKey(event.createdAt);
    let dayBucket = dayMap.get(day);
    if (!dayBucket) {
      dayBucket = emptyBucket();
      dayMap.set(day, dayBucket);
    }
    addToBucket(dayBucket, event);

    let userBucket = userMap.get(event.userId);
    if (!userBucket) {
      userBucket = emptyBucket();
      userMap.set(event.userId, userBucket);
    }
    addToBucket(userBucket, event);
  }

  const byDay = Array.from(dayMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, bucket]) => ({ day, ...bucket }));

  const byUser = Array.from(userMap.entries())
    .sort(([, a], [, b]) => b.totalCostUsd - a.totalCostUsd)
    .map(([userId, bucket]) => ({ userId, ...bucket }));

  return { totals, byDay, byUser };
}
