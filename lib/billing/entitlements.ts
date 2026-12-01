import {
  PACK_CREDITS,
  PACK_EXPIRY_MONTHS,
  PLANS,
  type PlanId,
  type PlanLimits,
} from "./plans";

export type SubscriptionStatus = "active" | "past_due" | "cancelled" | "expired";

export type SubscriptionSnapshot = {
  plan: PlanId;
  status: SubscriptionStatus;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  cancelAtPeriodEnd: boolean;
  updatedAt: number;
};

export type BalanceState = {
  monthlyRemaining: number;
  monthlyResetAt: number;
  packRemaining: number;
  packExpiresAt: number | null;
};

export type Entitlement = {
  plan: PlanId;
  limits: PlanLimits;
  status: SubscriptionStatus | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
};

const PLAN_RANK: Record<PlanId, number> = { free: 0, creator: 1, pro: 2 };

export function nextUtcMonthStart(nowMs: number): number {
  const date = new Date(nowMs);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0);
}

export function addMonthsUtc(ms: number, months: number): number {
  const date = new Date(ms);
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();
  const millis = date.getUTCMilliseconds();
  const shifted = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0),
  ).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  shifted.setUTCHours(hours, minutes, seconds, millis);
  return shifted.getTime();
}

export function initialFreeBalance(nowMs: number): BalanceState {
  return {
    monthlyRemaining: PLANS.free.monthlyCredits,
    monthlyResetAt: nextUtcMonthStart(nowMs),
    packRemaining: 0,
    packExpiresAt: null,
  };
}

export function hasPaidAccess(sub: SubscriptionSnapshot, nowMs: number): boolean {
  if (sub.plan === "free" || sub.status === "expired") {
    return false;
  }
  if (sub.status === "active") {
    return true;
  }
  return (
    (sub.status === "past_due" || sub.status === "cancelled") &&
    nowMs < sub.currentPeriodEnd
  );
}

export function resolveEntitlement(
  sub: SubscriptionSnapshot | null,
  nowMs: number,
): Entitlement {
  if (!sub || !hasPaidAccess(sub, nowMs)) {
    return {
      plan: "free",
      limits: PLANS.free,
      status: sub?.status ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    };
  }
  return {
    plan: sub.plan,
    limits: PLANS[sub.plan],
    status: sub.status,
    currentPeriodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
  };
}

export function pickSubscription<T extends SubscriptionSnapshot>(
  subs: readonly T[],
  nowMs: number,
): T | null {
  let best: T | null = null;
  for (const sub of subs) {
    if (!best) {
      best = sub;
      continue;
    }
    const nextPlan = resolveEntitlement(sub, nowMs).plan;
    const bestPlan = resolveEntitlement(best, nowMs).plan;
    if (PLAN_RANK[nextPlan] !== PLAN_RANK[bestPlan]) {
      if (PLAN_RANK[nextPlan] > PLAN_RANK[bestPlan]) {
        best = sub;
      }
      continue;
    }
    if (sub.updatedAt > best.updatedAt) {
      best = sub;
    }
  }
  return best;
}

export function usablePackCredits(balance: BalanceState, nowMs: number): number {
  if (balance.packRemaining <= 0) {
    return 0;
  }
  if (balance.packExpiresAt === null || nowMs >= balance.packExpiresAt) {
    return 0;
  }
  return balance.packRemaining;
}

export type LedgerDraft = {
  delta: number;
  bucket: "monthly" | "pack";
  reason: "grant" | "debit" | "refund" | "pack_purchase" | "reset" | "adjustment";
  idempotencyKey: string;
};

export function applyLazyFreeReset(
  balance: BalanceState,
  nowMs: number,
  userId: string,
): { balance: BalanceState; entry: LedgerDraft | null } {
  if (nowMs < balance.monthlyResetAt) {
    return { balance, entry: null };
  }
  const next: BalanceState = {
    ...balance,
    monthlyRemaining: PLANS.free.monthlyCredits,
    monthlyResetAt: nextUtcMonthStart(nowMs),
  };
  const delta = next.monthlyRemaining - balance.monthlyRemaining;
  if (delta === 0) {
    return { balance: next, entry: null };
  }
  return {
    balance: next,
    entry: {
      delta,
      bucket: "monthly",
      reason: "reset",
      idempotencyKey: `free-reset:${userId}:${balance.monthlyResetAt}`,
    },
  };
}

export function applyPackPurchase(balance: BalanceState, nowMs: number): BalanceState {
  return {
    ...balance,
    packRemaining: usablePackCredits(balance, nowMs) + PACK_CREDITS,
    packExpiresAt: addMonthsUtc(nowMs, PACK_EXPIRY_MONTHS),
  };
}

export function capMonthlyToFree(balance: BalanceState): {
  balance: BalanceState;
  delta: number;
} {
  const monthlyRemaining = Math.min(
    Math.max(0, balance.monthlyRemaining),
    PLANS.free.monthlyCredits,
  );
  return {
    balance: { ...balance, monthlyRemaining },
    delta: monthlyRemaining - balance.monthlyRemaining,
  };
}

export function grantMonthly(balance: BalanceState, plan: PlanId, resetAt: number): {
  balance: BalanceState;
  delta: number;
} {
  const monthlyRemaining = PLANS[plan].monthlyCredits;
  return {
    balance: { ...balance, monthlyRemaining, monthlyResetAt: resetAt },
    delta: monthlyRemaining - balance.monthlyRemaining,
  };
}

export function displayCredits(
  plan: PlanId,
  balance: BalanceState | null,
  nowMs: number,
  userId: string,
): { monthlyRemaining: number; packRemaining: number } {
  const base =
    balance ??
    (plan === "free"
      ? initialFreeBalance(nowMs)
      : {
          monthlyRemaining: PLANS[plan].monthlyCredits,
          monthlyResetAt: nextUtcMonthStart(nowMs),
          packRemaining: 0,
          packExpiresAt: null,
        });
  const shown = plan === "free" ? applyLazyFreeReset(base, nowMs, userId).balance : base;
  return {
    monthlyRemaining: shown.monthlyRemaining,
    packRemaining: usablePackCredits(shown, nowMs),
  };
}
