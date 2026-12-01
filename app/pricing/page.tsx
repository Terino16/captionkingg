import Link from "next/link";
import { PayButton } from "@/components/billing/PayButton";
import { isDodoConfigured } from "@/lib/billing/provider";
import { PACK_CREDITS, PLANS, type PlanId } from "@/lib/billing/plans";

const PLAN_ORDER: PlanId[] = ["free", "creator", "pro"];

export default function PricingPage() {
  const paymentsEnabled = isDodoConfigured();

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Plans</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Credits are spent when an export starts. One credit covers up to 60 seconds,
          then another credit for each extra minute. Your plan is checked on the server.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const plan = PLANS[id];
          return (
            <section key={id} className="flex flex-col gap-4 rounded-xl border border-border p-5">
              <div>
                <h2 className="text-lg font-semibold">{plan.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {plan.monthlyCredits} credits each month
                </p>
              </div>
              <ul className="flex flex-1 flex-col gap-1 text-sm">
                <li>Up to {plan.maxDurationSec} seconds</li>
                <li>{plan.maxHeight >= 1920 ? "Up to 1080p" : "720p"} export</li>
                <li>{plan.watermark ? "Watermark" : "No watermark"}</li>
                <li>{plan.dailyExports} exports per day</li>
                <li>
                  {plan.maxConcurrentRenders === 1
                    ? "1 export at a time"
                    : `${plan.maxConcurrentRenders} exports at a time`}
                </li>
              </ul>
              <PayButton
                enabled={paymentsEnabled && id !== "free"}
                label="Subscribe"
                idleLabel={id === "free" ? "Included" : "Payments coming soon"}
              />
            </section>
          );
        })}
      </div>
      <section
        id="credit-pack"
        className="flex scroll-mt-24 flex-col gap-3 rounded-xl border border-border p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="text-lg font-semibold">Credit pack</h2>
          <p className="text-sm text-muted-foreground">
            {PACK_CREDITS} extra credits. They expire 12 months after your latest pack purchase
            and are used after monthly credits.
          </p>
        </div>
        <PayButton enabled={paymentsEnabled} label="Buy pack" idleLabel="Payments coming soon" />
      </section>
      <p className="text-sm text-muted-foreground">
        Already subscribed?{" "}
        <Link href="/billing" className="underline underline-offset-4">
          View billing
        </Link>
      </p>
    </main>
  );
}
