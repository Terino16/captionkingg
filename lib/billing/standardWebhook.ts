import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SEC = 5 * 60;

export class WebhookVerifyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerifyError";
  }
}

/**
 * Standard Webhooks (the scheme Dodo documents).
 * Headers: webhook-id, webhook-timestamp, webhook-signature.
 * Signed content is `${id}.${timestamp}.${rawBody}`.
 * Secret is `whsec_` plus base64, or raw base64.
 */
export function verifyStandardWebhook(input: {
  secret: string;
  payload: string;
  id: string;
  timestamp: string;
  signature: string;
  nowMs?: number;
}): void {
  if (
    input.id.trim().length === 0 ||
    input.timestamp.trim().length === 0 ||
    input.signature.trim().length === 0 ||
    input.secret.trim().length === 0
  ) {
    throw new WebhookVerifyError("missing signature");
  }
  const timestampSec = Number(input.timestamp);
  if (!Number.isFinite(timestampSec) || !Number.isInteger(timestampSec)) {
    throw new WebhookVerifyError("invalid timestamp");
  }
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSec - timestampSec) > TOLERANCE_SEC) {
    throw new WebhookVerifyError("stale timestamp");
  }
  const expected = signStandardWebhook({
    secret: input.secret,
    id: input.id,
    timestamp: input.timestamp,
    payload: input.payload,
  });
  const candidates = input.signature
    .split(" ")
    .map((part) => (part.startsWith("v1,") ? part.slice(3) : ""))
    .filter((part) => part.length > 0);
  const matches = candidates.some((candidate) => safeEqual(candidate, expected));
  if (!matches) {
    throw new WebhookVerifyError("invalid signature");
  }
}

export function signStandardWebhook(input: {
  secret: string;
  id: string;
  timestamp: string;
  payload: string;
}): string {
  const key = decodeWebhookSecret(input.secret);
  return createHmac("sha256", key)
    .update(`${input.id}.${input.timestamp}.${input.payload}`)
    .digest("base64");
}

function decodeWebhookSecret(secret: string): Buffer {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length === 0) {
    throw new WebhookVerifyError("invalid secret");
  }
  return decoded;
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
