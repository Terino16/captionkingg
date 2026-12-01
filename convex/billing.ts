import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireServerSecret } from "./serverSecret";
import {
  addMonthsUtc,
  applyLazyFreeReset,
  applyPackPurchase as purchasePack,
  capMonthlyToFree,
  displayCredits,
  grantMonthly,
  initialFreeBalance,
  nextUtcMonthStart,
  pickSubscription,
  resolveEntitlement,
  usablePackCredits,
  type BalanceState,
  type Entitlement,
  type LedgerDraft,
  type SubscriptionSnapshot,
} from "../lib/billing/entitlements";
import { EMPHASIS_REPICK_CREDITS, PACK_CREDITS, PACK_EXPIRY_MONTHS } from "../lib/billing/plans";
import {
  debitIdempotencyKey,
  emphasisDebitKey,
  emphasisRefundKey,
  planReserve,
  refundIdempotencyKey,
  spendCredits,
} from "../lib/billing/reserve";
import { utcDayStartMs } from "../lib/limits";
import { Timeline } from "../lib/timeline/schema";

const planValidator = v.union(
  v.literal("free"),
  v.literal("creator"),
  v.literal("pro"),
);

const statusValidator = v.union(
  v.literal("active"),
  v.literal("past_due"),
  v.literal("cancelled"),
  v.literal("expired"),
);

const bucketValidator = v.union(v.literal("monthly"), v.literal("pack"));

const reasonValidator = v.union(
  v.literal("grant"),
  v.literal("debit"),
  v.literal("refund"),
  v.literal("pack_purchase"),
  v.literal("reset"),
  v.literal("adjustment"),
);

const limitsValidator = v.object({
  monthlyCredits: v.number(),
  maxDurationSec: v.number(),
  maxHeight: v.number(),
  watermark: v.boolean(),
  dailyExports: v.number(),
  maxConcurrentRenders: v.number(),
});

const ledgerValidator = v.object({
  delta: v.number(),
  bucket: bucketValidator,
  reason: reasonValidator,
  createdAt: v.number(),
});

const billingViewValidator = v.object({
  plan: planValidator,
  status: v.union(statusValidator, v.null()),
  currentPeriodEnd: v.union(v.number(), v.null()),
  cancelAtPeriodEnd: v.boolean(),
  monthlyRemaining: v.number(),
  packRemaining: v.number(),
  limits: limitsValidator,
  ledger: v.array(ledgerValidator),
});

const subscriptionEventValidator = v.union(
  v.literal("activated"),
  v.literal("renewed"),
  v.literal("payment_failed"),
  v.literal("cancelled"),
  v.literal("expired"),
);

const eventResultValidator = v.object({
  status: v.union(
    v.literal("applied"),
    v.literal("duplicate"),
    v.literal("out_of_order"),
    v.literal("ignored"),
  ),
});

type ReadCtx = QueryCtx | MutationCtx;

function requireAdmin(actorUserId: string): void {
  const allowed = (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  if (!allowed.includes(actorUserId)) {
    throw new ConvexError({ code: "forbidden", message: "Admin only" });
  }
}

function toSnapshot(doc: Doc<"subscriptions">): SubscriptionSnapshot {
  return {
    plan: doc.plan,
    status: doc.status,
    currentPeriodStart: doc.currentPeriodStart,
    currentPeriodEnd: doc.currentPeriodEnd,
    cancelAtPeriodEnd: doc.cancelAtPeriodEnd,
    updatedAt: doc.updatedAt,
  };
}

function toBalance(doc: Doc<"creditBalances">): BalanceState {
  return {
    monthlyRemaining: doc.monthlyRemaining,
    monthlyResetAt: doc.monthlyResetAt,
    packRemaining: doc.packRemaining,
    packExpiresAt: doc.packExpiresAt ?? null,
  };
}

function limitsOf(entitlement: Entitlement) {
  return {
    monthlyCredits: entitlement.limits.monthlyCredits,
    maxDurationSec: entitlement.limits.maxDurationSec,
    maxHeight: entitlement.limits.maxHeight,
    watermark: entitlement.limits.watermark,
    dailyExports: entitlement.limits.dailyExports,
    maxConcurrentRenders: entitlement.limits.maxConcurrentRenders,
  };
}

async function loadSubscriptions(ctx: ReadCtx, userId: string) {
  return ctx.db
    .query("subscriptions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(20);
}

async function loadBalance(ctx: ReadCtx, userId: string) {
  return ctx.db
    .query("creditBalances")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

async function saveBalance(
  ctx: MutationCtx,
  userId: string,
  balance: BalanceState,
  existing: Doc<"creditBalances"> | null,
): Promise<void> {
  const next = {
    userId,
    monthlyRemaining: balance.monthlyRemaining,
    monthlyResetAt: balance.monthlyResetAt,
    packRemaining: balance.packRemaining,
    ...(balance.packExpiresAt === null ? {} : { packExpiresAt: balance.packExpiresAt }),
  };
  if (existing) {
    await ctx.db.replace(existing._id, next);
    return;
  }
  await ctx.db.insert("creditBalances", next);
}

async function findLedgerByKey(ctx: ReadCtx, idempotencyKey: string) {
  return ctx.db
    .query("creditLedger")
    .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey))
    .unique();
}

async function insertLedgerOnce(
  ctx: MutationCtx,
  row: {
    userId: string;
    delta: number;
    bucket: "monthly" | "pack";
    reason: LedgerDraft["reason"];
    renderId?: Id<"renders">;
    eventId?: string;
    idempotencyKey: string;
    createdAt: number;
  },
): Promise<boolean> {
  const existing = await findLedgerByKey(ctx, row.idempotencyKey);
  if (existing) {
    return false;
  }
  await ctx.db.insert("creditLedger", row);
  return true;
}

async function findBillingEvent(ctx: ReadCtx, eventId: string) {
  return ctx.db
    .query("billingEvents")
    .withIndex("by_event_id", (q) => q.eq("eventId", eventId))
    .unique();
}

async function recordBillingEvent(
  ctx: MutationCtx,
  eventId: string,
  type: string,
  occurredAt: number,
): Promise<void> {
  const existing = await findBillingEvent(ctx, eventId);
  if (existing) {
    return;
  }
  await ctx.db.insert("billingEvents", {
    eventId,
    type,
    processedAt: occurredAt,
  });
}

async function entitlementFor(
  ctx: ReadCtx,
  userId: string,
  nowMs: number,
): Promise<Entitlement> {
  const rows = await loadSubscriptions(ctx, userId);
  const picked = pickSubscription(rows.map(toSnapshot), nowMs);
  return resolveEntitlement(picked, nowMs);
}

async function countExportsToday(
  ctx: ReadCtx,
  userId: string,
  dayStart: number,
  cap: number,
): Promise<number> {
  let count = 0;
  const statuses = ["queued", "rendering", "done"] as const;
  for (const status of statuses) {
    const rows = await ctx.db
      .query("renders")
      .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", status))
      .order("desc")
      .take(cap + 1);
    for (const row of rows) {
      if (row._creationTime < dayStart) {
        break;
      }
      count += 1;
    }
  }
  return count;
}

async function countActiveRenders(ctx: ReadCtx, userId: string, cap: number): Promise<number> {
  const queued = await ctx.db
    .query("renders")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "queued"))
    .take(cap);
  const rendering = await ctx.db
    .query("renders")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "rendering"))
    .take(cap);
  return queued.length + rendering.length;
}

function emptyView(nowMs: number) {
  const entitlement = resolveEntitlement(null, nowMs);
  return {
    plan: entitlement.plan,
    status: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    monthlyRemaining: 0,
    packRemaining: 0,
    limits: limitsOf(entitlement),
    ledger: [],
  };
}

export const me = query({
  args: { nowMs: v.number() },
  returns: billingViewValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = identity?.subject;
    if (!userId) {
      return emptyView(args.nowMs);
    }
    const rows = await loadSubscriptions(ctx, userId);
    const pickedDoc = pickSubscription(rows, args.nowMs);
    const entitlement = resolveEntitlement(
      pickedDoc ? toSnapshot(pickedDoc) : null,
      args.nowMs,
    );
    const balanceDoc = await loadBalance(ctx, userId);
    const shown = displayCredits(
      entitlement.plan,
      balanceDoc ? toBalance(balanceDoc) : null,
      args.nowMs,
      userId,
    );
    const ledger = await ctx.db
      .query("creditLedger")
      .withIndex("by_user_and_created_at", (q) => q.eq("userId", userId))
      .order("desc")
      .take(20);
    return {
      plan: entitlement.plan,
      status: entitlement.status,
      currentPeriodEnd: entitlement.currentPeriodEnd,
      cancelAtPeriodEnd: entitlement.cancelAtPeriodEnd,
      monthlyRemaining: shown.monthlyRemaining,
      packRemaining: shown.packRemaining,
      limits: limitsOf(entitlement),
      ledger: ledger.map((row) => ({
        delta: row.delta,
        bucket: row.bucket,
        reason: row.reason,
        createdAt: row.createdAt,
      })),
    };
  },
});

export const limitsForServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    nowMs: v.number(),
  },
  returns: limitsValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const entitlement = await entitlementFor(ctx, args.userId, args.nowMs);
    return limitsOf(entitlement);
  },
});

export const applySubscriptionEvent = mutation({
  args: {
    serverSecret: v.string(),
    eventId: v.string(),
    occurredAt: v.number(),
    type: subscriptionEventValidator,
    userId: v.string(),
    providerCustomerId: v.string(),
    providerSubscriptionId: v.string(),
    productId: v.string(),
    plan: v.union(planValidator, v.null()),
    currentPeriodStart: v.union(v.number(), v.null()),
    currentPeriodEnd: v.union(v.number(), v.null()),
  },
  returns: eventResultValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (await findBillingEvent(ctx, args.eventId)) {
      return { status: "duplicate" as const };
    }
    const existing = await ctx.db
      .query("subscriptions")
      .withIndex("by_provider_subscription", (q) =>
        q.eq("providerSubscriptionId", args.providerSubscriptionId),
      )
      .unique();
    if (existing?.lastEventId) {
      const last = await findBillingEvent(ctx, existing.lastEventId);
      if (last && args.occurredAt < last.processedAt) {
        await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
        return { status: "out_of_order" as const };
      }
    }
    if (existing && existing.userId !== args.userId) {
      await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
      return { status: "ignored" as const };
    }

    const now = Date.now();
    if (args.type === "activated" || args.type === "renewed") {
      if (
        (args.plan !== "creator" && args.plan !== "pro") ||
        args.currentPeriodStart === null ||
        args.currentPeriodEnd === null ||
        args.currentPeriodEnd <= args.currentPeriodStart
      ) {
        await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
        return { status: "ignored" as const };
      }
      const fields = {
        userId: args.userId,
        provider: "dodo" as const,
        providerCustomerId: args.providerCustomerId,
        providerSubscriptionId: args.providerSubscriptionId,
        productId: args.productId,
        plan: args.plan,
        status: "active" as const,
        currentPeriodStart: args.currentPeriodStart,
        currentPeriodEnd: args.currentPeriodEnd,
        cancelAtPeriodEnd: false,
        updatedAt: now,
        lastEventId: args.eventId,
      };
      if (existing) {
        await ctx.db.replace(existing._id, fields);
      } else {
        await ctx.db.insert("subscriptions", fields);
      }
      const balanceDoc = await loadBalance(ctx, args.userId);
      const current = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(now);
      const granted = grantMonthly(current, args.plan, args.currentPeriodEnd);
      await saveBalance(ctx, args.userId, granted.balance, balanceDoc);
      if (granted.delta !== 0) {
        await insertLedgerOnce(ctx, {
          userId: args.userId,
          delta: granted.delta,
          bucket: "monthly",
          reason: "reset",
          eventId: args.eventId,
          idempotencyKey: `sub:${args.eventId}:reset`,
          createdAt: now,
        });
      }
      await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
      return { status: "applied" as const };
    }

    if (!existing) {
      await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
      return { status: "ignored" as const };
    }

    const periodStart = args.currentPeriodStart ?? existing.currentPeriodStart;
    const periodEnd = args.currentPeriodEnd ?? existing.currentPeriodEnd;
    if (args.type === "payment_failed") {
      await ctx.db.patch(existing._id, {
        status: "past_due",
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        updatedAt: now,
        lastEventId: args.eventId,
      });
      await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
      return { status: "applied" as const };
    }
    if (args.type === "cancelled") {
      await ctx.db.patch(existing._id, {
        status: "cancelled",
        cancelAtPeriodEnd: true,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        updatedAt: now,
        lastEventId: args.eventId,
      });
      await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
      return { status: "applied" as const };
    }

    await ctx.db.patch(existing._id, {
      status: "expired",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      updatedAt: now,
      lastEventId: args.eventId,
    });
    await capUserToFree(ctx, args.userId, `downgrade:${existing._id}:${periodEnd}`, now);
    await recordBillingEvent(ctx, args.eventId, args.type, args.occurredAt);
    return { status: "applied" as const };
  },
});

export const applyPackPurchase = mutation({
  args: {
    serverSecret: v.string(),
    eventId: v.string(),
    occurredAt: v.number(),
    userId: v.string(),
    providerCustomerId: v.string(),
  },
  returns: eventResultValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (await findBillingEvent(ctx, args.eventId)) {
      return { status: "duplicate" as const };
    }
    const balanceDoc = await loadBalance(ctx, args.userId);
    const current = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(args.occurredAt);
    if (current.packExpiresAt !== null) {
      const lastPurchaseAt = addMonthsUtc(current.packExpiresAt, -PACK_EXPIRY_MONTHS);
      if (args.occurredAt < lastPurchaseAt) {
        await recordBillingEvent(ctx, args.eventId, "pack_purchase", args.occurredAt);
        return { status: "out_of_order" as const };
      }
    }
    const next = purchasePack(current, args.occurredAt);
    await saveBalance(ctx, args.userId, next, balanceDoc);
    await insertLedgerOnce(ctx, {
      userId: args.userId,
      delta: PACK_CREDITS,
      bucket: "pack",
      reason: "pack_purchase",
      eventId: args.eventId,
      idempotencyKey: `pack:${args.eventId}`,
      createdAt: Date.now(),
    });
    await recordBillingEvent(ctx, args.eventId, "pack_purchase", args.occurredAt);
    void args.providerCustomerId;
    return { status: "applied" as const };
  },
});

export const grantCredits = mutation({
  args: {
    serverSecret: v.string(),
    actorUserId: v.string(),
    userId: v.string(),
    amount: v.number(),
    bucket: bucketValidator,
    idempotencyKey: v.string(),
  },
  returns: eventResultValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    requireAdmin(args.actorUserId);
    if (!Number.isInteger(args.amount) || args.amount <= 0 || args.amount > 10_000) {
      throw new ConvexError({ code: "invalid_body", message: "Credit amount is invalid" });
    }
    if (args.idempotencyKey.trim().length === 0 || args.idempotencyKey.length > 200) {
      throw new ConvexError({ code: "invalid_body", message: "Idempotency key is invalid" });
    }
    if (await findLedgerByKey(ctx, args.idempotencyKey)) {
      return { status: "duplicate" as const };
    }
    const now = Date.now();
    const balanceDoc = await loadBalance(ctx, args.userId);
    const current = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(now);
    const next: BalanceState =
      args.bucket === "monthly"
        ? { ...current, monthlyRemaining: current.monthlyRemaining + args.amount }
        : {
            ...current,
            packRemaining: usablePackCredits(current, now) + args.amount,
            packExpiresAt: addMonthsUtc(now, PACK_EXPIRY_MONTHS),
          };
    await saveBalance(ctx, args.userId, next, balanceDoc);
    await insertLedgerOnce(ctx, {
      userId: args.userId,
      delta: args.amount,
      bucket: args.bucket,
      reason: "grant",
      idempotencyKey: args.idempotencyKey,
      createdAt: now,
    });
    return { status: "applied" as const };
  },
});

const emphasisChargeValidator = v.union(
  v.object({
    ok: v.literal(true),
    status: v.union(v.literal("charged"), v.literal("duplicate")),
    monthlyCharged: v.number(),
    packCharged: v.number(),
  }),
  v.object({
    ok: v.literal(false),
    code: v.literal("NO_CREDITS"),
    message: v.string(),
  }),
);

export const chargeEmphasisRepick = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    idempotencyKey: v.string(),
  },
  returns: emphasisChargeValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (args.idempotencyKey.trim().length < 8 || args.idempotencyKey.length > 180) {
      throw new ConvexError({ code: "invalid_body", message: "Idempotency key is invalid" });
    }
    const primary = await findLedgerByKey(ctx, `${args.idempotencyKey}:debit`);
    const extra = await findLedgerByKey(ctx, `${args.idempotencyKey}:debit:pack`);
    if (primary || extra) {
      return {
        ok: true as const,
        status: "duplicate" as const,
        monthlyCharged: chargedAmount(primary, "monthly") + chargedAmount(extra, "monthly"),
        packCharged: chargedAmount(primary, "pack") + chargedAmount(extra, "pack"),
      };
    }

    const now = Date.now();
    const entitlement = await entitlementFor(ctx, args.userId, now);
    const balanceDoc = await loadBalance(ctx, args.userId);
    let balance = balanceForEntitlement(balanceDoc, entitlement, now);
    const reset =
      entitlement.plan === "free"
        ? applyLazyFreeReset(balance, now, args.userId)
        : { balance, entry: null };
    balance = reset.balance;
    const spent = spendCredits(balance, EMPHASIS_REPICK_CREDITS, now);
    if (!spent.ok) {
      await saveBalance(ctx, args.userId, balance, balanceDoc);
      if (reset.entry) {
        await insertLedgerOnce(ctx, {
          userId: args.userId,
          delta: reset.entry.delta,
          bucket: reset.entry.bucket,
          reason: reset.entry.reason,
          idempotencyKey: reset.entry.idempotencyKey,
          createdAt: now,
        });
      }
      return {
        ok: false as const,
        code: "NO_CREDITS" as const,
        message: "You need 0.5 credits to re-pick emphasis.",
      };
    }

    await saveBalance(ctx, args.userId, spent.balance, balanceDoc);
    if (reset.entry) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: reset.entry.delta,
        bucket: reset.entry.bucket,
        reason: reset.entry.reason,
        idempotencyKey: reset.entry.idempotencyKey,
        createdAt: now,
      });
    }
    const both = spent.monthlyCharged > 0 && spent.packCharged > 0;
    if (spent.monthlyCharged > 0) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: -spent.monthlyCharged,
        bucket: "monthly",
        reason: "debit",
        idempotencyKey: emphasisDebitKey(args.idempotencyKey, "monthly", both),
        createdAt: now,
      });
    }
    if (spent.packCharged > 0) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: -spent.packCharged,
        bucket: "pack",
        reason: "debit",
        idempotencyKey: emphasisDebitKey(args.idempotencyKey, "pack", both),
        createdAt: now,
      });
    }
    return {
      ok: true as const,
      status: "charged" as const,
      monthlyCharged: spent.monthlyCharged,
      packCharged: spent.packCharged,
    };
  },
});

export const refundEmphasisRepick = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    idempotencyKey: v.string(),
  },
  returns: eventResultValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const primary = await findLedgerByKey(ctx, `${args.idempotencyKey}:debit`);
    const extra = await findLedgerByKey(ctx, `${args.idempotencyKey}:debit:pack`);
    if ((!primary && !extra) || (primary && primary.userId !== args.userId)) {
      return { status: "ignored" as const };
    }
    const now = Date.now();
    const balanceDoc = await loadBalance(ctx, args.userId);
    let balance = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(now);
    let refunded = false;
    for (const row of [primary, extra]) {
      if (!row || row.reason !== "debit" || row.delta >= 0) {
        continue;
      }
      const both = Boolean(primary && extra);
      const key = emphasisRefundKey(args.idempotencyKey, row.bucket, both);
      const inserted = await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: Math.abs(row.delta),
        bucket: row.bucket,
        reason: "refund",
        idempotencyKey: key,
        createdAt: now,
      });
      if (inserted) {
        balance =
          row.bucket === "monthly"
            ? { ...balance, monthlyRemaining: roundCredit(balance.monthlyRemaining + Math.abs(row.delta)) }
            : { ...balance, packRemaining: roundCredit(balance.packRemaining + Math.abs(row.delta)) };
        refunded = true;
      }
    }
    if (refunded) {
      await saveBalance(ctx, args.userId, balance, balanceDoc);
    }
    return { status: refunded ? ("applied" as const) : ("duplicate" as const) };
  },
});

function chargedAmount(
  row: { delta: number; bucket: "monthly" | "pack" } | null,
  bucket: "monthly" | "pack",
): number {
  if (!row || row.bucket !== bucket) {
    return 0;
  }
  return Math.abs(row.delta);
}

function roundCredit(value: number): number {
  return Math.round(value * 10) / 10;
}

export const reserveExportCredits = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      renderId: v.id("renders"),
      plan: planValidator,
      watermark: v.boolean(),
      outputWidth: v.number(),
      outputHeight: v.number(),
      creditsCharged: v.number(),
      timelineRevision: v.number(),
      timelineSnapshot: v.any(),
    }),
    v.object({
      ok: v.literal(false),
      code: v.union(
        v.literal("NO_CREDITS"),
        v.literal("DURATION_LIMIT"),
        v.literal("DAILY_LIMIT"),
        v.literal("ACTIVE_RENDER_LIMIT"),
      ),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = await ctx.db.get(args.projectId);
    if (!project || project.userId !== args.userId || project.deletedAt !== undefined) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.status !== "ready") {
      throw new ConvexError({
        code: "conflict",
        message: "Project must be ready before exporting",
      });
    }
    if (!project.sourceKey || project.sourceKey === "pending") {
      throw new ConvexError({ code: "conflict", message: "Source video is missing" });
    }
    const timeline = Timeline.safeParse(project.timeline);
    if (
      !timeline.success ||
      timeline.data.width <= 0 ||
      timeline.data.height <= 0 ||
      timeline.data.durationMs <= 0
    ) {
      throw new ConvexError({ code: "invalid_timeline", message: "Saved timeline is invalid" });
    }

    const now = Date.now();
    const entitlement = await entitlementFor(ctx, args.userId, now);
    const balanceDoc = await loadBalance(ctx, args.userId);
    const starting = balanceForEntitlement(balanceDoc, entitlement, now);
    const decision = planReserve({
      nowMs: now,
      userId: args.userId,
      durationMs: timeline.data.durationMs,
      width: timeline.data.width,
      height: timeline.data.height,
      plan: entitlement.plan,
      limits: entitlement.limits,
      balance: starting,
      exportsToday: await countExportsToday(
        ctx,
        args.userId,
        utcDayStartMs(now),
        entitlement.limits.dailyExports,
      ),
      activeRenders: await countActiveRenders(
        ctx,
        args.userId,
        entitlement.limits.maxConcurrentRenders,
      ),
    });

    await saveBalance(ctx, args.userId, decision.balance, balanceDoc);
    if (decision.resetEntry) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: decision.resetEntry.delta,
        bucket: decision.resetEntry.bucket,
        reason: decision.resetEntry.reason,
        idempotencyKey: decision.resetEntry.idempotencyKey,
        createdAt: now,
      });
    }
    if (!decision.ok) {
      return { ok: false as const, code: decision.code, message: decision.message };
    }

    const renderId = await ctx.db.insert("renders", {
      projectId: args.projectId,
      userId: args.userId,
      status: "queued",
      remotionRenderId: "pending",
      remotionBucket: "pending",
      functionName: "pending",
      progress: 0,
      timelineRevision: project.revision ?? 0,
      timelineSnapshot: timeline.data,
      plan: entitlement.plan,
      watermark: decision.watermark,
      outputWidth: decision.outputWidth,
      outputHeight: decision.outputHeight,
      creditsCharged: decision.creditsCharged,
      monthlyCharged: decision.monthlyCharged,
      packCharged: decision.packCharged,
    });
    await ctx.db.patch(renderId, { remotionRenderId: `pending:${renderId}` });

    const both = decision.monthlyCharged > 0 && decision.packCharged > 0;
    if (decision.monthlyCharged > 0) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: -decision.monthlyCharged,
        bucket: "monthly",
        reason: "debit",
        renderId,
        idempotencyKey: debitIdempotencyKey(renderId, "monthly", both),
        createdAt: now,
      });
    }
    if (decision.packCharged > 0) {
      await insertLedgerOnce(ctx, {
        userId: args.userId,
        delta: -decision.packCharged,
        bucket: "pack",
        reason: "debit",
        renderId,
        idempotencyKey: debitIdempotencyKey(renderId, "pack", both),
        createdAt: now,
      });
    }

    return {
      ok: true as const,
      renderId,
      plan: entitlement.plan,
      watermark: decision.watermark,
      outputWidth: decision.outputWidth,
      outputHeight: decision.outputHeight,
      creditsCharged: decision.creditsCharged,
      timelineRevision: project.revision ?? 0,
      timelineSnapshot: timeline.data,
    };
  },
});

export const refundExportCredits = mutation({
  args: {
    serverSecret: v.string(),
    renderId: v.id("renders"),
    error: v.union(v.string(), v.null()),
  },
  returns: eventResultValidator,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db.get(args.renderId);
    if (!render) {
      throw new ConvexError({ code: "not_found", message: "Render not found" });
    }
    if (render.status === "done") {
      return { status: "ignored" as const };
    }
    const monthly = render.monthlyCharged ?? 0;
    const pack = render.packCharged ?? 0;
    const both = monthly > 0 && pack > 0;
    const now = Date.now();
    const balanceDoc = await loadBalance(ctx, render.userId);
    let balance = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(now);
    let refunded = false;
    if (monthly > 0) {
      const inserted = await insertLedgerOnce(ctx, {
        userId: render.userId,
        delta: monthly,
        bucket: "monthly",
        reason: "refund",
        renderId: render._id,
        idempotencyKey: refundIdempotencyKey(render._id, "monthly", both),
        createdAt: now,
      });
      if (inserted) {
        balance = { ...balance, monthlyRemaining: balance.monthlyRemaining + monthly };
        refunded = true;
      }
    }
    if (pack > 0) {
      const inserted = await insertLedgerOnce(ctx, {
        userId: render.userId,
        delta: pack,
        bucket: "pack",
        reason: "refund",
        renderId: render._id,
        idempotencyKey: refundIdempotencyKey(render._id, "pack", both),
        createdAt: now,
      });
      if (inserted) {
        balance = { ...balance, packRemaining: balance.packRemaining + pack };
        refunded = true;
      }
    }
    if (refunded) {
      await saveBalance(ctx, render.userId, balance, balanceDoc);
    }
    if (render.status === "queued" || render.status === "rendering") {
      await ctx.db.patch(render._id, {
        status: "failed",
        error: (args.error ?? "Export failed").slice(0, 500),
      });
    }
    return { status: refunded ? ("applied" as const) : ("duplicate" as const) };
  },
});

export const downgradeExpired = mutation({
  args: {
    serverSecret: v.string(),
    nowMs: v.union(v.number(), v.null()),
  },
  returns: v.object({ downgraded: v.number() }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    return downgradeExpiredHandler(ctx, args.nowMs ?? Date.now());
  },
});

export const downgradeExpiredCron = internalMutation({
  args: {},
  returns: v.object({ downgraded: v.number() }),
  handler: async (ctx) => {
    return downgradeExpiredHandler(ctx, Date.now());
  },
});

async function downgradeExpiredHandler(ctx: MutationCtx, nowMs: number) {
  const batch = 25;
  let downgraded = 0;
  let more = false;
  for (const status of ["past_due", "cancelled"] as const) {
    const rows = await ctx.db
      .query("subscriptions")
      .withIndex("by_status_and_period_end", (q) =>
        q.eq("status", status).lt("currentPeriodEnd", nowMs),
      )
      .take(batch);
    if (rows.length === batch) {
      more = true;
    }
    for (const row of rows) {
      await ctx.db.patch(row._id, { status: "expired", updatedAt: nowMs });
      await capUserToFree(
        ctx,
        row.userId,
        `downgrade:${row._id}:${row.currentPeriodEnd}`,
        nowMs,
      );
      downgraded += 1;
    }
  }
  if (more) {
    await ctx.scheduler.runAfter(0, internal.billing.downgradeExpiredCron, {});
  }
  return { downgraded };
}

async function capUserToFree(
  ctx: MutationCtx,
  userId: string,
  idempotencyKey: string,
  nowMs: number,
): Promise<void> {
  const balanceDoc = await loadBalance(ctx, userId);
  const current = balanceDoc ? toBalance(balanceDoc) : initialFreeBalance(nowMs);
  const capped = capMonthlyToFree(current);
  if (capped.delta === 0) {
    if (!balanceDoc) {
      await saveBalance(ctx, userId, capped.balance, null);
    }
    return;
  }
  const inserted = await insertLedgerOnce(ctx, {
    userId,
    delta: capped.delta,
    bucket: "monthly",
    reason: "adjustment",
    idempotencyKey,
    createdAt: nowMs,
  });
  if (inserted) {
    await saveBalance(ctx, userId, capped.balance, balanceDoc);
  }
}

function balanceForEntitlement(
  balanceDoc: Doc<"creditBalances"> | null,
  entitlement: Entitlement,
  nowMs: number,
): BalanceState {
  if (balanceDoc) {
    return toBalance(balanceDoc);
  }
  if (entitlement.plan === "free") {
    return initialFreeBalance(nowMs);
  }
  return {
    monthlyRemaining: entitlement.limits.monthlyCredits,
    monthlyResetAt: entitlement.currentPeriodEnd ?? nextUtcMonthStart(nowMs),
    packRemaining: 0,
    packExpiresAt: null,
  };
}
