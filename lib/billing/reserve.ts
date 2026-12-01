import {
  checkActiveRenderLimit,
  checkDailyExportLimit,
  checkVideoDuration,
} from "../limits";
import {
  applyLazyFreeReset,
  usablePackCredits,
  type BalanceState,
  type LedgerDraft,
} from "./entitlements";
import { creditsForExport, type PlanId, type PlanLimits } from "./plans";

export type ReserveErrorCode =
  | "NO_CREDITS"
  | "DURATION_LIMIT"
  | "DAILY_LIMIT"
  | "ACTIVE_RENDER_LIMIT";

export type ReserveSuccess = {
  ok: true;
  balance: BalanceState;
  resetEntry: LedgerDraft | null;
  monthlyCharged: number;
  packCharged: number;
  creditsCharged: number;
  watermark: boolean;
  outputWidth: number;
  outputHeight: number;
};

export type ReserveFailure = {
  ok: false;
  code: ReserveErrorCode;
  message: string;
  balance: BalanceState;
  resetEntry: LedgerDraft | null;
};

export type ReserveDecision = ReserveSuccess | ReserveFailure;

export function evenDimension(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/** Scale the frame so its height fits the plan. 1080x1920 on Free becomes 720x1280. */
export function outputSizeForPlan(
  width: number,
  height: number,
  maxHeight: number,
): { width: number; height: number } {
  if (!(width > 0) || !(height > 0) || !(maxHeight > 0)) {
    return { width: 2, height: 2 };
  }
  if (height <= maxHeight) {
    return { width: evenDimension(width), height: evenDimension(height) };
  }
  return {
    width: evenDimension((width * maxHeight) / height),
    height: evenDimension(maxHeight),
  };
}

export function debitIdempotencyKey(
  renderId: string,
  bucket: "monthly" | "pack",
  bothBuckets: boolean,
): string {
  if (!bothBuckets || bucket === "monthly") {
    return `render:${renderId}:debit`;
  }
  return `render:${renderId}:debit:pack`;
}

export function roundCredits(value: number): number {
  return Math.round(value * 10) / 10;
}

export function spendCredits(
  balance: BalanceState,
  amount: number,
  nowMs: number,
):
  | {
      ok: true;
      balance: BalanceState;
      monthlyCharged: number;
      packCharged: number;
    }
  | { ok: false } {
  const cost = roundCredits(amount);
  if (!(cost > 0)) {
    return { ok: false };
  }
  const monthlyCharged = roundCredits(
    Math.min(Math.max(0, balance.monthlyRemaining), cost),
  );
  const packCharged = roundCredits(
    Math.min(usablePackCredits(balance, nowMs), roundCredits(cost - monthlyCharged)),
  );
  if (roundCredits(monthlyCharged + packCharged) + 1e-9 < cost) {
    return { ok: false };
  }
  const next: BalanceState = {
    ...balance,
    monthlyRemaining: roundCredits(balance.monthlyRemaining - monthlyCharged),
    packRemaining:
      packCharged > 0
        ? roundCredits(balance.packRemaining - packCharged)
        : balance.packRemaining,
  };
  if (balance.packExpiresAt !== null && nowMs >= balance.packExpiresAt) {
    next.packRemaining = 0;
  }
  return { ok: true, balance: next, monthlyCharged, packCharged };
}

export function emphasisDebitKey(
  idempotencyKey: string,
  bucket: "monthly" | "pack",
  bothBuckets: boolean,
): string {
  if (!bothBuckets || bucket === "monthly") {
    return `${idempotencyKey}:debit`;
  }
  return `${idempotencyKey}:debit:pack`;
}

export function emphasisRefundKey(
  idempotencyKey: string,
  bucket: "monthly" | "pack",
  bothBuckets: boolean,
): string {
  if (!bothBuckets || bucket === "monthly") {
    return `${idempotencyKey}:refund`;
  }
  return `${idempotencyKey}:refund:pack`;
}

export function refundIdempotencyKey(
  renderId: string,
  bucket: "monthly" | "pack",
  bothBuckets: boolean,
): string {
  if (!bothBuckets || bucket === "monthly") {
    return `render:${renderId}:refund`;
  }
  return `render:${renderId}:refund:pack`;
}

export function planReserve(input: {
  nowMs: number;
  userId: string;
  durationMs: number;
  width: number;
  height: number;
  plan: PlanId;
  limits: PlanLimits;
  balance: BalanceState;
  exportsToday: number;
  activeRenders: number;
}): ReserveDecision {
  const reset =
    input.plan === "free"
      ? applyLazyFreeReset(input.balance, input.nowMs, input.userId)
      : { balance: input.balance, entry: null };
  const balance = reset.balance;
  const resetEntry = reset.entry;

  const duration = checkVideoDuration(
    input.durationMs,
    input.limits.maxDurationSec * 1000,
  );
  if (!duration.ok) {
    return {
      ok: false,
      code: "DURATION_LIMIT",
      message: duration.message,
      balance,
      resetEntry,
    };
  }

  const daily = checkDailyExportLimit({
    userExportsToday: input.exportsToday,
    projectExportsToday: 0,
    maxUserExportsPerDay: input.limits.dailyExports,
    maxProjectExportsPerDay: null,
  });
  if (!daily.ok) {
    return {
      ok: false,
      code: "DAILY_LIMIT",
      message: daily.message,
      balance,
      resetEntry,
    };
  }

  const active = checkActiveRenderLimit(
    input.activeRenders,
    input.limits.maxConcurrentRenders,
  );
  if (!active.ok) {
    return {
      ok: false,
      code: "ACTIVE_RENDER_LIMIT",
      message: active.message,
      balance,
      resetEntry,
    };
  }

  const size = outputSizeForPlan(input.width, input.height, input.limits.maxHeight);
  const creditsCharged = creditsForExport({ durationMs: input.durationMs });
  const monthlyCharged = Math.min(Math.max(0, balance.monthlyRemaining), creditsCharged);
  const packAvailable = usablePackCredits(balance, input.nowMs);
  const packCharged = Math.min(packAvailable, creditsCharged - monthlyCharged);
  if (monthlyCharged + packCharged < creditsCharged) {
    return {
      ok: false,
      code: "NO_CREDITS",
      message: "You do not have enough credits for this export.",
      balance,
      resetEntry,
    };
  }

  const next: BalanceState = {
    ...balance,
    monthlyRemaining: balance.monthlyRemaining - monthlyCharged,
    packRemaining:
      packCharged > 0 ? balance.packRemaining - packCharged : balance.packRemaining,
  };
  if (balance.packExpiresAt !== null && input.nowMs >= balance.packExpiresAt) {
    next.packRemaining = 0;
  }

  return {
    ok: true,
    balance: next,
    resetEntry,
    monthlyCharged,
    packCharged,
    creditsCharged,
    watermark: input.limits.watermark,
    outputWidth: size.width,
    outputHeight: size.height,
  };
}
