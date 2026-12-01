import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  applyLazyFreeReset,
  capMonthlyToFree,
  hasPaidAccess,
  initialFreeBalance,
  resolveEntitlement,
  type SubscriptionSnapshot,
} from "@/lib/billing/entitlements";
import { planForProduct, mapDodoWebhook } from "@/lib/billing/dodoEvents";
import { EMPHASIS_REPICK_CREDITS, creditsForExport, PLANS } from "@/lib/billing/plans";
import { createDodoProvider, isDodoConfigured } from "@/lib/billing/provider";
import { outputSizeForPlan, planReserve, spendCredits } from "@/lib/billing/reserve";
import { verifyStandardWebhook } from "@/lib/billing/standardWebhook";
import { buildRenderInputProps } from "@/lib/renders/prepare";
import { Timeline } from "@/lib/timeline/schema";

const minute = 60_000;

describe("emphasis repick credits", () => {
  const now = Date.UTC(2026, 5, 15);

  it("spends 0.5 credits from monthly first", () => {
    const spent = spendCredits(
      {
        monthlyRemaining: 3,
        monthlyResetAt: now + 60_000,
        packRemaining: 2,
        packExpiresAt: now + 60_000,
      },
      EMPHASIS_REPICK_CREDITS,
      now,
    );
    expect(spent.ok).toBe(true);
    if (spent.ok) {
      expect(spent.monthlyCharged).toBe(0.5);
      expect(spent.packCharged).toBe(0);
      expect(spent.balance.monthlyRemaining).toBe(2.5);
    }
  });

  it("refuses a re-pick when less than 0.5 credits are usable", () => {
    const spent = spendCredits(
      {
        monthlyRemaining: 0,
        monthlyResetAt: now + 60_000,
        packRemaining: 4,
        packExpiresAt: now - 1,
      },
      EMPHASIS_REPICK_CREDITS,
      now,
    );
    expect(spent.ok).toBe(false);
  });
});

describe("creditsForExport", () => {
  it("charges one credit up to 60 seconds and one more for each partial minute", () => {
    expect(creditsForExport({ durationMs: 59_000 })).toBe(1);
    expect(creditsForExport({ durationMs: 60_000 })).toBe(1);
    expect(creditsForExport({ durationMs: 61_000 })).toBe(2);
    expect(creditsForExport({ durationMs: 120_000 })).toBe(2);
    expect(creditsForExport({ durationMs: 121_000 })).toBe(3);
  });
});

describe("planReserve", () => {
  const now = Date.UTC(2026, 5, 15, 12, 0, 0);

  it("spends monthly credits before pack credits", () => {
    const decision = planReserve({
      nowMs: now,
      userId: "user_1",
      durationMs: 61_000,
      width: 1080,
      height: 1920,
      plan: "pro",
      limits: PLANS.pro,
      balance: {
        monthlyRemaining: 1,
        monthlyResetAt: now + minute,
        packRemaining: 10,
        packExpiresAt: now + minute,
      },
      exportsToday: 0,
      activeRenders: 0,
    });
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.monthlyCharged).toBe(1);
      expect(decision.packCharged).toBe(1);
      expect(decision.balance.monthlyRemaining).toBe(0);
      expect(decision.balance.packRemaining).toBe(9);
    }
  });

  it("ignores an expired pack", () => {
    const decision = planReserve({
      nowMs: now,
      userId: "user_1",
      durationMs: 30_000,
      width: 720,
      height: 1280,
      plan: "free",
      limits: PLANS.free,
      balance: {
        monthlyRemaining: 0,
        monthlyResetAt: now + minute,
        packRemaining: 20,
        packExpiresAt: now - minute,
      },
      exportsToday: 0,
      activeRenders: 0,
    });
    expect(decision.ok).toBe(false);
    if (!decision.ok) {
      expect(decision.code).toBe("NO_CREDITS");
    }
  });

  it("resets free monthly credits when the reset time has passed", () => {
    const stale = initialFreeBalance(now - minute);
    stale.monthlyRemaining = 0;
    stale.monthlyResetAt = now - minute;
    const decision = planReserve({
      nowMs: now,
      userId: "user_1",
      durationMs: 30_000,
      width: 720,
      height: 1280,
      plan: "free",
      limits: PLANS.free,
      balance: stale,
      exportsToday: 0,
      activeRenders: 0,
    });
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.balance.monthlyRemaining).toBe(2);
      expect(decision.balance.monthlyResetAt).toBeGreaterThan(now);
      expect(decision.resetEntry?.reason).toBe("reset");
    }
  });

  it("rejects duration, daily, and concurrency limits for the active plan", () => {
    const base = {
      nowMs: now,
      userId: "user_1",
      width: 1080,
      height: 1920,
      balance: initialFreeBalance(now + minute),
      exportsToday: 0,
      activeRenders: 0,
    };
    const tooLong = planReserve({
      ...base,
      durationMs: 61_000,
      plan: "free",
      limits: PLANS.free,
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.code).toBe("DURATION_LIMIT");

    const daily = planReserve({
      ...base,
      durationMs: 30_000,
      plan: "free",
      limits: PLANS.free,
      exportsToday: PLANS.free.dailyExports,
    });
    expect(daily.ok).toBe(false);
    if (!daily.ok) expect(daily.code).toBe("DAILY_LIMIT");

    const busy = planReserve({
      ...base,
      durationMs: 30_000,
      plan: "pro",
      limits: PLANS.pro,
      activeRenders: PLANS.pro.maxConcurrentRenders,
    });
    expect(busy.ok).toBe(false);
    if (!busy.ok) expect(busy.code).toBe("ACTIVE_RENDER_LIMIT");
  });

  it("forces a watermark and 720p output on the free plan", () => {
    const decision = planReserve({
      nowMs: now,
      userId: "user_1",
      durationMs: 30_000,
      width: 1080,
      height: 1920,
      plan: "free",
      limits: PLANS.free,
      balance: initialFreeBalance(now + minute),
      exportsToday: 0,
      activeRenders: 0,
    });
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.watermark).toBe(true);
      expect(decision.outputWidth).toBe(720);
      expect(decision.outputHeight).toBe(1280);
    }
    expect(outputSizeForPlan(1080, 1920, PLANS.pro.maxHeight)).toEqual({
      width: 1080,
      height: 1920,
    });
  });
});

describe("subscription access", () => {
  const periodEnd = Date.UTC(2026, 6, 1);

  function subscription(status: SubscriptionSnapshot["status"]): SubscriptionSnapshot {
    return {
      plan: "creator",
      status,
      currentPeriodStart: periodEnd - 30 * 24 * 60 * 60 * 1000,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: status === "cancelled",
      updatedAt: periodEnd,
    };
  }

  it("keeps past-due access until the period ends, then downgrades and caps credits", () => {
    expect(hasPaidAccess(subscription("past_due"), periodEnd - 1)).toBe(true);
    expect(resolveEntitlement(subscription("past_due"), periodEnd - 1).plan).toBe("creator");
    expect(resolveEntitlement(subscription("past_due"), periodEnd).plan).toBe("free");
    expect(resolveEntitlement(subscription("expired"), periodEnd - 1).plan).toBe("free");
    const capped = capMonthlyToFree({
      monthlyRemaining: 30,
      monthlyResetAt: periodEnd,
      packRemaining: 4,
      packExpiresAt: periodEnd,
    });
    expect(capped.balance.monthlyRemaining).toBe(PLANS.free.monthlyCredits);
    expect(capped.balance.packRemaining).toBe(4);
    expect(capped.delta).toBe(PLANS.free.monthlyCredits - 30);
  });
});

describe("pack expiry math", () => {
  it("sets expiry 12 months after the purchase time", () => {
    const purchasedAt = Date.UTC(2026, 0, 31, 10, 0, 0);
    expect(addMonthsUtc(purchasedAt, 12)).toBe(Date.UTC(2027, 0, 31, 10, 0, 0));
  });
});

describe("dodo webhooks", () => {
  const products = {
    productCreator: "prod_creator",
    productPro: "prod_pro",
    productPack20: "prod_pack",
  };
  const secret = `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`;

  function signed(body: string, timestampSec: number) {
    const id = "msg_123";
    const timestamp = String(timestampSec);
    const signature = createHmac("sha256", Buffer.from("test-webhook-secret"))
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    return { id, timestamp, signature: `v1,${signature}` };
  }

  it("rejects a bad signature and a stale timestamp", () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);
    const body = JSON.stringify({ ok: true });
    const fresh = signed(body, Math.floor(now / 1000));
    expect(() =>
      verifyStandardWebhook({
        secret,
        payload: body,
        id: fresh.id,
        timestamp: fresh.timestamp,
        signature: "v1,bm90LXZhbGlk",
        nowMs: now,
      }),
    ).toThrow(/invalid signature/);
    const stale = signed(body, Math.floor(now / 1000) - 10 * 60);
    expect(() =>
      verifyStandardWebhook({
        secret,
        payload: body,
        id: stale.id,
        timestamp: stale.timestamp,
        signature: stale.signature,
        nowMs: now,
      }),
    ).toThrow(/stale/);
    expect(() =>
      verifyStandardWebhook({
        secret,
        payload: body,
        id: fresh.id,
        timestamp: fresh.timestamp,
        signature: fresh.signature,
        nowMs: now,
      }),
    ).not.toThrow();
  });

  it("maps product ids only through server config", () => {
    expect(planForProduct("prod_pro", products)).toBe("pro");
    expect(planForProduct("prod_other", products)).toBeNull();
    const mapped = mapDodoWebhook({
      eventId: "msg_1",
      products,
      body: {
        type: "payment.succeeded",
        timestamp: "2026-06-15T12:00:00.000Z",
        data: {
          product_id: "prod_pack",
          customer_id: "cus_1",
          metadata: { userId: "user_1" },
        },
      },
    });
    expect(mapped.action).toBe("pack");
    const unknown = mapDodoWebhook({
      eventId: "msg_2",
      products,
      body: {
        type: "subscription.active",
        timestamp: "2026-06-15T12:00:00.000Z",
        data: {
          subscription_id: "sub_1",
          product_id: "prod_unknown",
          customer_id: "cus_1",
          previous_billing_date: "2026-06-01T00:00:00.000Z",
          next_billing_date: "2026-07-01T00:00:00.000Z",
          metadata: { userId: "user_1" },
        },
      },
    });
    expect(unknown.action).toBe("ignore");
  });
});

describe("dodo provider", () => {
  it("throws not configured and does not require a network call", async () => {
    const provider = createDodoProvider({
      apiKey: null,
      webhookSecret: null,
      productCreator: null,
      productPro: null,
      productPack20: null,
    });
    await expect(provider.createCheckout({ userId: "user_1", plan: "pro" })).rejects.toThrow(
      "not configured",
    );
    expect(
      isDodoConfigured({
        apiKey: "key",
        webhookSecret: null,
        productCreator: "c",
        productPro: "p",
        productPack20: "pack",
      }),
    ).toBe(false);
  });
});

describe("render props", () => {
  it("puts the server watermark flag on input props", () => {
    const timeline = Timeline.parse({
      schemaVersion: 1,
      fps: 30,
      width: 1080,
      height: 1920,
      durationMs: 5000,
      tracks: [
        {
          id: "video",
          type: "video",
          clips: [
            {
              id: "clip",
              type: "video",
              src: "https://example.com/placeholder.mp4",
              srcKey: "u/user_1/orig.mp4",
              startMs: 0,
              inMs: 0,
              outMs: 5000,
              volume: 1,
              effects: [],
            },
          ],
        },
      ],
    });
    const props = buildRenderInputProps(timeline, "https://example.com/signed.mp4", {
      watermark: true,
      outputWidth: 720,
      outputHeight: 1280,
    });
    expect(props.watermark).toBe(true);
    expect(props.outputWidth).toBe(720);
    expect(props.outputHeight).toBe(1280);
    expect(timeline.tracks[0]?.type === "video" ? timeline.tracks[0].clips[0]?.src : "").toBe(
      "https://example.com/placeholder.mp4",
    );
  });
});

describe("lazy reset helper", () => {
  it("does not reset before monthlyResetAt", () => {
    const now = Date.UTC(2026, 3, 2);
    const balance = initialFreeBalance(now);
    const reset = applyLazyFreeReset(balance, now, "user_1");
    expect(reset.entry).toBeNull();
    expect(reset.balance.monthlyRemaining).toBe(PLANS.free.monthlyCredits);
  });
});
