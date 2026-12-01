export const PLAN_IDS = ["free", "creator", "pro"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = {
  id: PlanId;
  name: string;
  monthlyCredits: number;
  maxDurationSec: number;
  maxHeight: number;
  watermark: boolean;
  dailyExports: number;
  maxConcurrentRenders: number;
};

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: "free",
    name: "Free",
    monthlyCredits: 3,
    maxDurationSec: 60,
    maxHeight: 1280,
    watermark: true,
    dailyExports: 3,
    maxConcurrentRenders: 1,
  },
  creator: {
    id: "creator",
    name: "Creator",
    monthlyCredits: 30,
    maxDurationSec: 90,
    maxHeight: 1920,
    watermark: false,
    dailyExports: 10,
    maxConcurrentRenders: 1,
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyCredits: 100,
    maxDurationSec: 120,
    maxHeight: 1920,
    watermark: false,
    dailyExports: 25,
    maxConcurrentRenders: 2,
  },
};

/** Longest video any plan can export. Upload metadata may store up to this. */
export const ABSOLUTE_MAX_DURATION_MS =
  Math.max(...PLAN_IDS.map((id) => PLANS[id].maxDurationSec)) * 1000;

export const PACK_CREDITS = 20;
export const PACK_EXPIRY_MONTHS = 12;
/** Charged for every auto-emphasis run, including Re-pick, at any amount. */
export const EMPHASIS_REPICK_CREDITS = 0.5;

export function formatCredits(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function isPlanId(value: string): value is PlanId {
  return (PLAN_IDS as readonly string[]).includes(value);
}

export function planLimits(plan: PlanId): PlanLimits {
  return PLANS[plan];
}

/**
 * Credits charged for one export.
 * max(1, ceil(durationMs / 60000)). Integer math so 60000ms is exactly 1.
 */
export function creditsForExport(input: { durationMs: number }): number {
  const durationMs = input.durationMs;
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return 1;
  }
  const wholeMinutes = Math.floor(durationMs / 60_000);
  const remainder = durationMs % 60_000;
  const credits = remainder === 0 ? wholeMinutes : wholeMinutes + 1;
  return Math.max(1, credits);
}
