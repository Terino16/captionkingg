export type RateLimitedRoute =
  | "projects:create"
  | "projects:confirm-upload"
  | "projects:sync-transcript"
  | "projects:render"
  | "projects:timeline"
  | "projects:auto-emphasis"
  | "projects:rename"
  | "projects:delete"
  | "projects:thumbnail"
  | "projects:thumbnail-urls"
  | "projects:retry-upload";

export type RateLimitPolicy = {
  maxRequests: number;
  windowMs: number;
};

export const RATE_LIMIT_POLICIES: Record<RateLimitedRoute, RateLimitPolicy> = {
  "projects:create": { maxRequests: 20, windowMs: 60_000 },
  "projects:confirm-upload": { maxRequests: 30, windowMs: 60_000 },
  "projects:sync-transcript": { maxRequests: 60, windowMs: 60_000 },
  "projects:render": { maxRequests: 10, windowMs: 60_000 },
  "projects:timeline": { maxRequests: 120, windowMs: 60_000 },
  "projects:auto-emphasis": { maxRequests: 5, windowMs: 60_000 },
  "projects:rename": { maxRequests: 30, windowMs: 60_000 },
  "projects:delete": { maxRequests: 20, windowMs: 60_000 },
  "projects:thumbnail": { maxRequests: 30, windowMs: 60_000 },
  "projects:thumbnail-urls": { maxRequests: 60, windowMs: 60_000 },
  "projects:retry-upload": { maxRequests: 20, windowMs: 60_000 },
};

export type RateLimitWindow = {
  windowStartMs: number;
  retryAfterSeconds: number;
};

export type RateLimitDecision =
  | { allowed: true; remaining: number; windowStartMs: number }
  | { allowed: false; retryAfterSeconds: number; windowStartMs: number };

export function computeRateLimitWindow(
  nowMs: number,
  windowMs: number,
): RateLimitWindow {
  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const resetAtMs = windowStartMs + windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
  return { windowStartMs, retryAfterSeconds };
}

export function rateLimitKey(
  route: RateLimitedRoute,
  userId: string,
  windowStartMs: number,
): string {
  return `${route}:${userId}:${windowStartMs}`;
}

export function evaluateRateLimit(input: {
  currentCount: number;
  policy: RateLimitPolicy;
  nowMs: number;
}): RateLimitDecision {
  const { windowStartMs, retryAfterSeconds } = computeRateLimitWindow(
    input.nowMs,
    input.policy.windowMs,
  );
  if (input.currentCount >= input.policy.maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds,
      windowStartMs,
    };
  }
  return {
    allowed: true,
    remaining: Math.max(0, input.policy.maxRequests - input.currentCount - 1),
    windowStartMs,
  };
}
