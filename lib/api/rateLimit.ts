import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { getInternalApiSecret } from "@/lib/env";
import type { RateLimitedRoute } from "@/lib/rateLimit";

export async function enforceRateLimit(
  route: RateLimitedRoute,
  userId: string,
): Promise<NextResponse | null> {
  try {
    const decision = await fetchMutation(api.rateLimits.consume, {
      serverSecret: getInternalApiSecret(),
      route,
      userId,
    });
    if (decision.allowed) {
      return null;
    }
    return NextResponse.json(
      {
        ok: false as const,
        error: {
          code: "rate_limited",
          message: `Too many requests. Try again in ${decision.retryAfterSeconds} seconds.`,
          retryAfterSeconds: decision.retryAfterSeconds,
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(decision.retryAfterSeconds),
        },
      },
    );
  } catch {
    // Do not break user requests if the rate limit store has a transient error.
    return null;
  }
}
