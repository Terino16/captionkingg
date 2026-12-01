import path from "node:path";
import { ConvexHttpClient } from "convex/browser";
import { config as loadEnv } from "dotenv";
import { api } from "../convex/_generated/api";

const actions = ["activate", "renew", "fail", "cancel", "expire", "pack"] as const;
type Action = (typeof actions)[number];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    fail("Refusing to simulate billing events when NODE_ENV is production.");
  }
  const envPath = path.resolve(process.cwd(), ".env.local");
  const loaded = loadEnv({ path: envPath });
  if (loaded.error) {
    fail("Could not read .env.local");
  }
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const serverSecret = process.env.INTERNAL_API_SECRET;
  if (!convexUrl || !serverSecret) {
    fail("NEXT_PUBLIC_CONVEX_URL and INTERNAL_API_SECRET are required.");
  }

  const args = process.argv.slice(2);
  let plan: "creator" | "pro" = "creator";
  const positional: string[] = [];
  for (const arg of args) {
    if (arg.startsWith("--plan=")) {
      const value = arg.slice("--plan=".length);
      if (value !== "creator" && value !== "pro") {
        fail("Use --plan=creator or --plan=pro");
      }
      plan = value;
    } else if (arg.startsWith("--")) {
      fail(`Unknown option "${arg}"`);
    } else {
      positional.push(arg);
    }
  }
  const userId = positional[0];
  const action = positional[1];
  if (!userId || !action || positional.length !== 2 || !isAction(action)) {
    fail(
      "Usage: pnpm tsx scripts/simulate-billing-event.ts <userId> <activate|renew|fail|cancel|expire|pack> [--plan=creator|pro]",
    );
  }

  await run({
    convexUrl,
    serverSecret,
    userId,
    action,
    plan,
  });
}

function isAction(value: string): value is Action {
  return (actions as readonly string[]).includes(value);
}

async function run(input: {
  convexUrl: string;
  serverSecret: string;
  userId: string;
  action: Action;
  plan: "creator" | "pro";
}) {
  const client = new ConvexHttpClient(input.convexUrl);
  const now = Date.now();
  const eventId = `sim:${input.action}:${input.userId}:${now}`;
  if (input.action === "pack") {
    const result = await client.mutation(api.billing.applyPackPurchase, {
      serverSecret: input.serverSecret,
      eventId,
      occurredAt: now,
      userId: input.userId,
      providerCustomerId: `sim_cus_${input.userId}`,
    });
    console.log(JSON.stringify(result));
    return;
  }
  const periodStart = now - 60_000;
  const periodEnd = now + 30 * 24 * 60 * 60 * 1000;
  const result = await client.mutation(api.billing.applySubscriptionEvent, {
    serverSecret: input.serverSecret,
    eventId,
    occurredAt: now,
    type: eventType(input.action),
    userId: input.userId,
    providerCustomerId: `sim_cus_${input.userId}`,
    providerSubscriptionId: `sim_sub_${input.userId}`,
    productId: `sim_${input.plan}`,
    plan: input.plan,
    currentPeriodStart: periodStart,
    currentPeriodEnd: input.action === "expire" ? now - 1_000 : periodEnd,
  });
  console.log(JSON.stringify(result));
}

function eventType(action: Exclude<Action, "pack">) {
  switch (action) {
    case "activate":
      return "activated" as const;
    case "renew":
      return "renewed" as const;
    case "fail":
      return "payment_failed" as const;
    case "cancel":
      return "cancelled" as const;
    case "expire":
      return "expired" as const;
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Billing simulation failed";
  console.error(message);
  process.exit(1);
});
