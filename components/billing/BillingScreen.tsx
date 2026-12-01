"use client";

import Link from "next/link";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { PLANS } from "@/lib/billing/plans";

export function BillingScreen() {
  const entitlements = useEntitlements();
  if (entitlements.loading && !entitlements.fromCache) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10">
        <div className="h-8 w-40 animate-pulse rounded bg-muted" />
        <div className="h-28 animate-pulse rounded-xl bg-muted" />
      </main>
    );
  }

  const renewal = entitlements.currentPeriodEnd
    ? new Date(entitlements.currentPeriodEnd).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "No renewal date";

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
          <p className="text-sm text-muted-foreground">
            This page shows your plan. Exports are still checked on the server.
          </p>
        </div>
        <Link href="/pricing" className="text-sm underline underline-offset-4">
          Plans
        </Link>
      </div>
      <section className="grid gap-3 rounded-xl border border-border p-5 sm:grid-cols-2">
        <Fact label="Plan" value={PLANS[entitlements.plan].name} />
        <Fact label="Status" value={statusLabel(entitlements.status)} />
        <Fact
          label="Monthly credits"
          value={entitlements.monthlyRemaining === null ? "…" : String(entitlements.monthlyRemaining)}
        />
        <Fact
          label="Pack credits"
          value={entitlements.packRemaining === null ? "…" : String(entitlements.packRemaining)}
        />
        <Fact label="Renews" value={renewal} />
        <Fact
          label="Cancel at period end"
          value={entitlements.cancelAtPeriodEnd ? "Yes" : "No"}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Recent credit activity</h2>
        {entitlements.ledger.length === 0 ? (
          <p className="text-sm text-muted-foreground">No credit activity yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {entitlements.ledger.map((entry, index) => (
              <li key={`${entry.createdAt}-${index}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  {entry.reason.replaceAll("_", " ")} · {entry.bucket}
                </span>
                <span className="font-medium">
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium">{value}</div>
    </div>
  );
}

function statusLabel(status: "active" | "past_due" | "cancelled" | "expired" | null): string {
  if (status === "active") return "Active";
  if (status === "past_due") return "Past due";
  if (status === "cancelled") return "Cancelled";
  if (status === "expired") return "Expired";
  return "Free";
}
