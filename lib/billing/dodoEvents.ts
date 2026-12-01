import { z } from "zod";
import type { PlanId } from "./plans";

export type DodoProductConfig = {
  productCreator: string | null;
  productPro: string | null;
  productPack20: string | null;
};

export type SubscriptionEventName =
  | "activated"
  | "renewed"
  | "payment_failed"
  | "cancelled"
  | "expired";

export type MappedSubscription = {
  action: "subscription";
  eventId: string;
  occurredAt: number;
  type: SubscriptionEventName;
  userId: string;
  providerCustomerId: string;
  providerSubscriptionId: string;
  productId: string;
  plan: Exclude<PlanId, "free">;
  currentPeriodStart: number;
  currentPeriodEnd: number;
};

export type MappedPack = {
  action: "pack";
  eventId: string;
  occurredAt: number;
  userId: string;
  providerCustomerId: string;
  productId: string;
};

export type MappedDodoEvent =
  | { action: "ignore" }
  | { action: "invalid"; message: string }
  | MappedSubscription
  | MappedPack;

const envelopeSchema = z.object({
  type: z.string().min(1),
  timestamp: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
});

const SUBSCRIPTION_TYPES: Record<string, SubscriptionEventName> = {
  "subscription.active": "activated",
  "subscription.renewed": "renewed",
  "subscription.on_hold": "payment_failed",
  "subscription.failed": "payment_failed",
  "payment.failed": "payment_failed",
  "subscription.cancelled": "cancelled",
  "subscription.expired": "expired",
};

export function mapDodoWebhook(input: {
  eventId: string;
  body: unknown;
  products: DodoProductConfig;
}): MappedDodoEvent {
  if (input.eventId.trim().length === 0) {
    return { action: "invalid", message: "Webhook id is missing" };
  }
  const parsed = envelopeSchema.safeParse(input.body);
  if (!parsed.success) {
    return { action: "invalid", message: "Webhook payload is not valid" };
  }
  const occurredAt = Date.parse(parsed.data.timestamp);
  if (!Number.isFinite(occurredAt)) {
    return { action: "invalid", message: "Webhook timestamp is not valid" };
  }
  const data = parsed.data.data;
  if (parsed.data.type === "payment.succeeded") {
    return mapPackOrIgnore({
      eventId: input.eventId,
      occurredAt,
      data,
      products: input.products,
    });
  }
  const type = SUBSCRIPTION_TYPES[parsed.data.type];
  if (!type) {
    return { action: "ignore" };
  }
  const userId = readUserId(data);
  const providerSubscriptionId = readString(data, "subscription_id");
  const productId = readProductId(data);
  const providerCustomerId = readCustomerId(data);
  if (!userId || !providerSubscriptionId || !productId || !providerCustomerId) {
    return { action: "invalid", message: "Webhook is missing subscription fields" };
  }
  const plan = planForProduct(productId, input.products);
  if (!plan) {
    return { action: "ignore" };
  }
  const period = readPeriod(data, occurredAt, type);
  if (!period) {
    return { action: "invalid", message: "Webhook is missing the billing period" };
  }
  return {
    action: "subscription",
    eventId: input.eventId,
    occurredAt,
    type,
    userId,
    providerCustomerId,
    providerSubscriptionId,
    productId,
    plan,
    currentPeriodStart: period.start,
    currentPeriodEnd: period.end,
  };
}

function mapPackOrIgnore(input: {
  eventId: string;
  occurredAt: number;
  data: Record<string, unknown>;
  products: DodoProductConfig;
}): MappedDodoEvent {
  const productId = readProductId(input.data);
  if (!productId || !input.products.productPack20 || productId !== input.products.productPack20) {
    return { action: "ignore" };
  }
  const userId = readUserId(input.data);
  const providerCustomerId = readCustomerId(input.data);
  if (!userId || !providerCustomerId) {
    return { action: "invalid", message: "Webhook is missing the pack customer" };
  }
  return {
    action: "pack",
    eventId: input.eventId,
    occurredAt: input.occurredAt,
    userId,
    providerCustomerId,
    productId,
  };
}

export function planForProduct(
  productId: string,
  products: DodoProductConfig,
): Exclude<PlanId, "free"> | null {
  if (products.productCreator && productId === products.productCreator) {
    return "creator";
  }
  if (products.productPro && productId === products.productPro) {
    return "pro";
  }
  return null;
}

function readPeriod(
  data: Record<string, unknown>,
  occurredAt: number,
  type: SubscriptionEventName,
): { start: number; end: number } | null {
  const start = readTime(data, "previous_billing_date") ?? readTime(data, "created_at");
  const end = readTime(data, "next_billing_date") ?? readTime(data, "expires_at");
  if (start !== null && end !== null && end > start) {
    return { start, end };
  }
  if (type === "payment_failed" || type === "cancelled" || type === "expired") {
    if (end !== null) {
      return { start: start ?? occurredAt, end };
    }
  }
  return null;
}

function readUserId(data: Record<string, unknown>): string | null {
  const metadata = data.metadata;
  if (!metadata || typeof metadata !== "object") {
    return null;
  }
  const record = metadata as Record<string, unknown>;
  return readBounded(record.userId) ?? readBounded(record.user_id);
}

function readCustomerId(data: Record<string, unknown>): string | null {
  const direct = readString(data, "customer_id");
  if (direct) {
    return direct;
  }
  const customer = data.customer;
  if (!customer || typeof customer !== "object") {
    return null;
  }
  return readString(customer as Record<string, unknown>, "customer_id");
}

function readProductId(data: Record<string, unknown>): string | null {
  const direct = readString(data, "product_id");
  if (direct) {
    return direct;
  }
  const cart = data.product_cart;
  if (!Array.isArray(cart) || !cart[0] || typeof cart[0] !== "object") {
    return null;
  }
  return readString(cart[0] as Record<string, unknown>, "product_id");
}

function readString(data: Record<string, unknown>, key: string): string | null {
  return readBounded(data[key]);
}

function readBounded(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 200) {
    return null;
  }
  return trimmed;
}

function readTime(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
