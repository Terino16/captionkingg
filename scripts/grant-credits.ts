import path from "node:path";
import { ConvexHttpClient } from "convex/browser";
import { config as loadEnv } from "dotenv";
import { api } from "../convex/_generated/api";
import { getAdminUserIds } from "../lib/env";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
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
  let bucket: "monthly" | "pack" = "monthly";
  const positional: string[] = [];
  for (const arg of args) {
    if (arg.startsWith("--bucket=")) {
      const value = arg.slice("--bucket=".length);
      if (value !== "monthly" && value !== "pack") {
        fail("Use --bucket=monthly or --bucket=pack");
      }
      bucket = value;
    } else if (arg.startsWith("--")) {
      fail(`Unknown option "${arg}"`);
    } else {
      positional.push(arg);
    }
  }
  const actorUserId = positional[0];
  const userId = positional[1];
  const amount = Number(positional[2]);
  if (!actorUserId || !userId || positional.length !== 3 || !Number.isInteger(amount) || amount <= 0) {
    fail(
      "Usage: pnpm tsx scripts/grant-credits.ts <adminUserId> <userId> <amount> [--bucket=monthly|pack]",
    );
  }
  if (!getAdminUserIds().has(actorUserId)) {
    fail("That admin user id is not in ADMIN_USER_IDS.");
  }

  const client = new ConvexHttpClient(convexUrl);
  const result = await client.mutation(api.billing.grantCredits, {
    serverSecret,
    actorUserId,
    userId,
    amount,
    bucket,
    idempotencyKey: `admin:${actorUserId}:${userId}:${Date.now()}`,
  });
  console.log(JSON.stringify(result));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Could not grant credits";
  console.error(message);
  process.exit(1);
});
