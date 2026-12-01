import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { mapDodoWebhook } from "@/lib/billing/dodoEvents";
import { WebhookVerifyError, verifyStandardWebhook } from "@/lib/billing/standardWebhook";
import { jsonError, jsonOk } from "@/lib/api/http";
import { getDodoConfig, getInternalApiSecret } from "@/lib/env";

export async function POST(request: Request): Promise<Response> {
  const config = getDodoConfig();
  if (!config.webhookSecret) {
    return jsonError("unauthorized", "Invalid webhook signature", 401);
  }

  const payload = await request.text();
  const eventId = request.headers.get("webhook-id") ?? "";
  const timestamp = request.headers.get("webhook-timestamp") ?? "";
  const signature = request.headers.get("webhook-signature") ?? "";

  try {
    verifyStandardWebhook({
      secret: config.webhookSecret,
      payload,
      id: eventId,
      timestamp,
      signature,
    });
  } catch (error) {
    if (error instanceof WebhookVerifyError) {
      return jsonError("unauthorized", "Invalid webhook signature", 401);
    }
    return jsonError("unauthorized", "Invalid webhook signature", 401);
  }

  let body: unknown;
  try {
    body = JSON.parse(payload) as unknown;
  } catch {
    return jsonError("invalid_body", "Webhook payload is not valid", 400);
  }

  const mapped = mapDodoWebhook({
    eventId,
    body,
    products: {
      productCreator: config.productCreator,
      productPro: config.productPro,
      productPack20: config.productPack20,
    },
  });

  if (mapped.action === "invalid") {
    return jsonError("invalid_body", mapped.message, 400);
  }
  if (mapped.action === "ignore") {
    return jsonOk({ ignored: true });
  }

  const serverSecret = getInternalApiSecret();
  try {
    if (mapped.action === "pack") {
      await fetchMutation(api.billing.applyPackPurchase, {
        serverSecret,
        eventId: mapped.eventId,
        occurredAt: mapped.occurredAt,
        userId: mapped.userId,
        providerCustomerId: mapped.providerCustomerId,
      });
    } else {
      await fetchMutation(api.billing.applySubscriptionEvent, {
        serverSecret,
        eventId: mapped.eventId,
        occurredAt: mapped.occurredAt,
        type: mapped.type,
        userId: mapped.userId,
        providerCustomerId: mapped.providerCustomerId,
        providerSubscriptionId: mapped.providerSubscriptionId,
        productId: mapped.productId,
        plan: mapped.plan,
        currentPeriodStart: mapped.currentPeriodStart,
        currentPeriodEnd: mapped.currentPeriodEnd,
      });
    }
  } catch {
    return jsonError("webhook_failed", "Could not apply billing event", 500);
  }

  return jsonOk({ received: true });
}
