// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it, beforeEach } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = (
  import.meta as unknown as {
    glob: (pattern: string[]) => Record<string, () => Promise<unknown>>;
  }
).glob(["./**/*.ts", "!./**/*.test.ts"]);

const SECRET = "test-internal-secret";

function timeline(durationMs: number, width = 1080, height = 1920) {
  return {
    schemaVersion: 1,
    fps: 30,
    width,
    height,
    durationMs,
    tracks: [
      {
        id: "video",
        type: "video",
        clips: [
          {
            id: "clip",
            type: "video",
            src: "https://example.com/video.mp4",
            srcKey: "u/user_1/orig.mp4",
            startMs: 0,
            inMs: 0,
            outMs: durationMs,
            volume: 1,
            effects: [],
          },
        ],
      },
    ],
  };
}

beforeEach(() => {
  process.env.INTERNAL_API_SECRET = SECRET;
  process.env.ADMIN_USER_IDS = "admin_1";
});

describe("billing mutations", () => {
  it("lets exactly one of two concurrent reserves spend the last credit", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const ids = await t.run(async (ctx) => {
      await ctx.db.insert("subscriptions", {
        userId: "user_1",
        provider: "dodo",
        providerCustomerId: "cus_1",
        providerSubscriptionId: "sub_1",
        productId: "prod_pro",
        plan: "pro",
        status: "active",
        currentPeriodStart: now - 60_000,
        currentPeriodEnd: now + 86_400_000,
        cancelAtPeriodEnd: false,
        updatedAt: now,
      });
      await ctx.db.insert("creditBalances", {
        userId: "user_1",
        monthlyRemaining: 1,
        monthlyResetAt: now + 86_400_000,
        packRemaining: 0,
      });
      const first = await ctx.db.insert("projects", {
        userId: "user_1",
        title: "One",
        status: "ready",
        sourceKey: "u/user_1/one.mp4",
        schemaVersion: 1,
        revision: 1,
        timeline: timeline(30_000),
      });
      const second = await ctx.db.insert("projects", {
        userId: "user_1",
        title: "Two",
        status: "ready",
        sourceKey: "u/user_1/two.mp4",
        schemaVersion: 1,
        revision: 1,
        timeline: timeline(30_000),
      });
      return { first, second };
    });

    const results = await Promise.all([
      t.mutation(api.billing.reserveExportCredits, {
        serverSecret: SECRET,
        userId: "user_1",
        projectId: ids.first,
      }),
      t.mutation(api.billing.reserveExportCredits, {
        serverSecret: SECRET,
        userId: "user_1",
        projectId: ids.second,
      }),
    ]);
    const succeeded = results.filter((result) => result.ok);
    const failed = results.filter((result) => !result.ok);
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    if (!failed[0]?.ok) {
      expect(failed[0]?.code).toBe("NO_CREDITS");
    }
    const balance = await t.run(async (ctx) => {
      return ctx.db
        .query("creditBalances")
        .withIndex("by_user", (q) => q.eq("userId", "user_1"))
        .unique();
    });
    expect(balance?.monthlyRemaining).toBe(0);
  });

  it("refunds the charged bucket once", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const projectId = await t.run(async (ctx) => {
      await ctx.db.insert("creditBalances", {
        userId: "user_1",
        monthlyRemaining: 0,
        monthlyResetAt: now + 86_400_000,
        packRemaining: 5,
        packExpiresAt: now + 86_400_000,
      });
      return ctx.db.insert("projects", {
        userId: "user_1",
        title: "Pack",
        status: "ready",
        sourceKey: "u/user_1/pack.mp4",
        schemaVersion: 1,
        revision: 1,
        timeline: timeline(30_000, 720, 1280),
      });
    });
    const reserved = await t.mutation(api.billing.reserveExportCredits, {
      serverSecret: SECRET,
      userId: "user_1",
      projectId,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) {
      return;
    }
    const first = await t.mutation(api.billing.refundExportCredits, {
      serverSecret: SECRET,
      renderId: reserved.renderId,
      error: "Render failed",
    });
    const second = await t.mutation(api.billing.refundExportCredits, {
      serverSecret: SECRET,
      renderId: reserved.renderId,
      error: "Render failed",
    });
    expect(first.status).toBe("applied");
    expect(second.status).toBe("duplicate");
    const balance = await t.run(async (ctx) => {
      return ctx.db
        .query("creditBalances")
        .withIndex("by_user", (q) => q.eq("userId", "user_1"))
        .unique();
    });
    expect(balance?.monthlyRemaining).toBe(0);
    expect(balance?.packRemaining).toBe(5);
    const ledger = await t.run(async (ctx) => {
      return ctx.db
        .query("creditLedger")
        .withIndex("by_render", (q) => q.eq("renderId", reserved.renderId))
        .take(10);
    });
    const refunds = ledger.filter((row) => row.reason === "refund");
    expect(refunds).toHaveLength(1);
    expect(refunds[0]?.bucket).toBe("pack");
    expect(refunds[0]?.delta).toBe(1);
  });

  it("keeps past-due access until the period ends, then the downgrade caps credits", async () => {
    const t = convexTest(schema, modules);
    const start = Date.UTC(2026, 5, 1);
    const end = Date.UTC(2026, 6, 1);
    await t.mutation(api.billing.applySubscriptionEvent, {
      serverSecret: SECRET,
      eventId: "evt_activate",
      occurredAt: start,
      type: "activated",
      userId: "user_1",
      providerCustomerId: "cus_1",
      providerSubscriptionId: "sub_1",
      productId: "prod_creator",
      plan: "creator",
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });
    await t.mutation(api.billing.applySubscriptionEvent, {
      serverSecret: SECRET,
      eventId: "evt_fail",
      occurredAt: start + 10_000,
      type: "payment_failed",
      userId: "user_1",
      providerCustomerId: "cus_1",
      providerSubscriptionId: "sub_1",
      productId: "prod_creator",
      plan: "creator",
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });
    const asUser = t.withIdentity({ subject: "user_1" });
    const during = await asUser.query(api.billing.me, { nowMs: end - 1_000 });
    expect(during.plan).toBe("creator");
    expect(during.status).toBe("past_due");
    expect(during.monthlyRemaining).toBe(30);

    const replay = await t.mutation(api.billing.applySubscriptionEvent, {
      serverSecret: SECRET,
      eventId: "evt_fail",
      occurredAt: start + 10_000,
      type: "payment_failed",
      userId: "user_1",
      providerCustomerId: "cus_1",
      providerSubscriptionId: "sub_1",
      productId: "prod_creator",
      plan: "creator",
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });
    expect(replay.status).toBe("duplicate");

    const older = await t.mutation(api.billing.applySubscriptionEvent, {
      serverSecret: SECRET,
      eventId: "evt_old",
      occurredAt: start,
      type: "renewed",
      userId: "user_1",
      providerCustomerId: "cus_1",
      providerSubscriptionId: "sub_1",
      productId: "prod_creator",
      plan: "creator",
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });
    expect(older.status).toBe("out_of_order");

    const downgraded = await t.mutation(api.billing.downgradeExpired, {
      serverSecret: SECRET,
      nowMs: end + 1_000,
    });
    expect(downgraded.downgraded).toBe(1);
    const after = await asUser.query(api.billing.me, { nowMs: end + 1_000 });
    expect(after.plan).toBe("free");
    expect(after.monthlyRemaining).toBeLessThanOrEqual(3);
  });

  it("refuses server mutations for a client identity without the server secret", async () => {
    const t = convexTest(schema, modules);
    const asUser = t.withIdentity({ subject: "user_1" });
    const projectId = await t.run(async (ctx) => {
      return ctx.db.insert("projects", {
        userId: "user_1",
        title: "Mine",
        status: "ready",
        sourceKey: "u/user_1/mine.mp4",
        schemaVersion: 1,
        timeline: timeline(30_000),
      });
    });
    const calls = [
      asUser.mutation(api.billing.applySubscriptionEvent, {
        serverSecret: "client-token",
        eventId: "evt",
        occurredAt: 1,
        type: "activated",
        userId: "user_1",
        providerCustomerId: "cus",
        providerSubscriptionId: "sub",
        productId: "prod",
        plan: "pro",
        currentPeriodStart: 1,
        currentPeriodEnd: 2,
      }),
      asUser.mutation(api.billing.applyPackPurchase, {
        serverSecret: "client-token",
        eventId: "evt_pack",
        occurredAt: 1,
        userId: "user_1",
        providerCustomerId: "cus",
      }),
      asUser.mutation(api.billing.grantCredits, {
        serverSecret: "client-token",
        actorUserId: "admin_1",
        userId: "user_1",
        amount: 5,
        bucket: "monthly",
        idempotencyKey: "grant-1",
      }),
      asUser.mutation(api.billing.reserveExportCredits, {
        serverSecret: "client-token",
        userId: "user_1",
        projectId,
      }),
      asUser.mutation(api.billing.refundExportCredits, {
        serverSecret: "client-token",
        renderId: "renders:missing" as Id<"renders">,
        error: null,
      }),
      asUser.mutation(api.billing.downgradeExpired, {
        serverSecret: "client-token",
        nowMs: 1,
      }),
      asUser.mutation(api.billing.chargeEmphasisRepick, {
        serverSecret: "client-token",
        userId: "user_1",
        idempotencyKey: "emphasis:client",
      }),
      asUser.mutation(api.billing.refundEmphasisRepick, {
        serverSecret: "client-token",
        userId: "user_1",
        idempotencyKey: "emphasis:client",
      }),
    ];
    const settled = await Promise.allSettled(calls);
    expect(settled.every((result) => result.status === "rejected")).toBe(true);
    const balance = await t.run(async (ctx) => {
      return ctx.db
        .query("creditBalances")
        .withIndex("by_user", (q) => q.eq("userId", "user_1"))
        .unique();
    });
    expect(balance).toBeNull();
  });

  it("returns only the signed-in user's billing view", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("creditBalances", {
        userId: "user_1",
        monthlyRemaining: 1,
        monthlyResetAt: now + 86_400_000,
        packRemaining: 0,
      });
      await ctx.db.insert("creditBalances", {
        userId: "user_2",
        monthlyRemaining: 50,
        monthlyResetAt: now + 86_400_000,
        packRemaining: 20,
        packExpiresAt: now + 86_400_000,
      });
    });
    const asUser = t.withIdentity({ subject: "user_1" });
    const view = await asUser.query(api.billing.me, { nowMs: now });
    expect(view.monthlyRemaining).toBe(1);
    expect(view.packRemaining).toBe(0);
    expect(view.plan).toBe("free");
  });

  it("charges 0.5 credits for an emphasis re-pick and refunds that charge once", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("creditBalances", {
        userId: "user_1",
        monthlyRemaining: 1,
        monthlyResetAt: now + 86_400_000,
        packRemaining: 0,
      });
    });
    const first = await t.mutation(api.billing.chargeEmphasisRepick, {
      serverSecret: SECRET,
      userId: "user_1",
      idempotencyKey: "emphasis:repick-1",
    });
    const replay = await t.mutation(api.billing.chargeEmphasisRepick, {
      serverSecret: SECRET,
      userId: "user_1",
      idempotencyKey: "emphasis:repick-1",
    });
    expect(first.ok).toBe(true);
    expect(replay.ok && replay.status).toBe("duplicate");
    const refunded = await t.mutation(api.billing.refundEmphasisRepick, {
      serverSecret: SECRET,
      userId: "user_1",
      idempotencyKey: "emphasis:repick-1",
    });
    const again = await t.mutation(api.billing.refundEmphasisRepick, {
      serverSecret: SECRET,
      userId: "user_1",
      idempotencyKey: "emphasis:repick-1",
    });
    expect(refunded.status).toBe("applied");
    expect(again.status).toBe("duplicate");
    const balance = await t.run(async (ctx) => {
      return ctx.db
        .query("creditBalances")
        .withIndex("by_user", (q) => q.eq("userId", "user_1"))
        .unique();
    });
    expect(balance?.monthlyRemaining).toBe(1);
  });
});
