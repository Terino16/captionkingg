import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireServerSecret } from "./serverSecret";
import {
  evaluateRateLimit,
  RATE_LIMIT_POLICIES,
  rateLimitKey,
  type RateLimitedRoute,
} from "../lib/rateLimit";

const routeValidator = v.union(
  v.literal("projects:create"),
  v.literal("projects:confirm-upload"),
  v.literal("projects:sync-transcript"),
  v.literal("projects:render"),
  v.literal("projects:timeline"),
  v.literal("projects:auto-emphasis"),
  v.literal("projects:rename"),
  v.literal("projects:delete"),
  v.literal("projects:thumbnail"),
  v.literal("projects:thumbnail-urls"),
  v.literal("projects:retry-upload"),
);

export const consume = mutation({
  args: {
    serverSecret: v.string(),
    route: routeValidator,
    userId: v.string(),
  },
  returns: v.union(
    v.object({ allowed: v.literal(true), remaining: v.number() }),
    v.object({ allowed: v.literal(false), retryAfterSeconds: v.number() }),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const policy = RATE_LIMIT_POLICIES[args.route as RateLimitedRoute];
    const nowMs = Date.now();
    const initialDecision = evaluateRateLimit({
      currentCount: 0,
      policy,
      nowMs,
    });
    const key = rateLimitKey(
      args.route as RateLimitedRoute,
      args.userId,
      initialDecision.windowStartMs,
    );

    const existing = await ctx.db
      .query("rateLimits")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();

    const currentCount = existing?.count ?? 0;
    const decision = evaluateRateLimit({ currentCount, policy, nowMs });
    if (!decision.allowed) {
      return {
        allowed: false as const,
        retryAfterSeconds: decision.retryAfterSeconds,
      };
    }

    if (existing) {
      await ctx.db.patch(existing._id, { count: existing.count + 1 });
    } else {
      await ctx.db.insert("rateLimits", {
        key,
        count: 1,
        windowStartMs: decision.windowStartMs,
      });
    }

    return { allowed: true as const, remaining: decision.remaining };
  },
});
