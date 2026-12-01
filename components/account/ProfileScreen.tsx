"use client";

import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import { useState } from "react";
import { AccountAvatar } from "@/components/account/AccountAvatar";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { buttonVariants } from "@/components/ui/button";
import { formatCredits, PLANS } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const REASON_LABEL = {
  grant: "Grant",
  debit: "Spent",
  refund: "Refund",
  pack_purchase: "Credit pack",
  reset: "Monthly reset",
  adjustment: "Adjustment",
} as const;

export function ProfileScreen() {
  const { isLoaded, user } = useUser();
  const { signOut } = useClerk();
  const entitlements = useEntitlements();
  const [signingOut, setSigningOut] = useState(false);

  if (!isLoaded || (entitlements.loading && !entitlements.fromCache)) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10">
        <div className="h-8 w-32 animate-pulse rounded bg-muted" />
        <div className="h-28 animate-pulse rounded-2xl bg-muted" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl bg-muted" />
          <div className="h-44 animate-pulse rounded-2xl bg-muted" />
        </div>
      </main>
    );
  }

  const name = user?.fullName || user?.username || "Account";
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const joined = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  const plan = PLANS[entitlements.plan];
  const monthly = entitlements.monthlyRemaining;
  const pack = entitlements.packRemaining;
  const credits = entitlements.credits;
  const monthlyRatio =
    monthly === null || plan.monthlyCredits <= 0
      ? 0
      : Math.min(1, Math.max(0, monthly / plan.monthlyCredits));
  const renewal = entitlements.currentPeriodEnd
    ? new Date(entitlements.currentPeriodEnd).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  async function logOut() {
    setSigningOut(true);
    try {
      await signOut({ redirectUrl: "/" });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="profile-rise">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-sm text-muted-foreground">
          Your plan, the credits you have left, and the account you sign in with.
        </p>
      </div>

      <section
        className="profile-rise flex flex-col gap-4 rounded-2xl border border-border p-5 sm:flex-row sm:items-center sm:justify-between"
        style={{ animationDelay: "70ms" }}
      >
        <div className="flex min-w-0 items-center gap-4">
          <AccountAvatar src={user?.imageUrl ?? null} name={name} className="size-14 text-lg" />
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold">{name}</div>
            {email ? <div className="truncate text-sm text-muted-foreground">{email}</div> : null}
            <div className="mt-1 text-xs text-muted-foreground">
              {plan.name}
              {joined ? ` · Joined ${joined}` : ""}
            </div>
          </div>
        </div>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline" }))}
          disabled={signingOut}
          onClick={() => void logOut()}
        >
          {signingOut ? "Logging out" : "Log out"}
        </button>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section
          className="profile-rise flex flex-col gap-4 rounded-2xl border border-border p-5"
          style={{ animationDelay: "130ms" }}
        >
          <div>
            <div className="text-xs text-muted-foreground">Credits left</div>
            <div className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
              {credits === null ? "…" : formatCredits(credits)}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Monthly</span>
              <span className="tabular-nums">
                {monthly === null ? "…" : formatCredits(monthly)} of {plan.monthlyCredits}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ width: `${Math.round(monthlyRatio * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Pack</span>
              <span className="tabular-nums">{pack === null ? "…" : formatCredits(pack)}</span>
            </div>
          </div>
          <Link
            href="/pricing#credit-pack"
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            Buy credits
          </Link>
        </section>

        <section
          className="profile-rise flex flex-col gap-4 rounded-2xl border border-border p-5"
          style={{ animationDelay: "180ms" }}
        >
          <div>
            <div className="text-xs text-muted-foreground">Plan</div>
            <div className="mt-1 text-lg font-semibold">{plan.name}</div>
            <p className="text-sm text-muted-foreground">{statusLabel(entitlements.status)}</p>
          </div>
          <ul className="flex flex-1 flex-col gap-1 text-sm">
            <li>{plan.monthlyCredits} credits each month</li>
            <li>Up to {plan.maxDurationSec} seconds</li>
            <li>{plan.maxHeight >= 1920 ? "Up to 1080p" : "720p"} export</li>
            <li>{plan.watermark ? "Watermark on exports" : "No watermark"}</li>
            <li>{plan.dailyExports} exports per day</li>
            {renewal ? <li>Renews {renewal}</li> : null}
          </ul>
          <Link href="/pricing" className={cn(buttonVariants(), "w-full")}>
            {entitlements.plan === "pro" ? "View plans" : "Upgrade"}
          </Link>
        </section>
      </div>

      <section className="profile-rise flex flex-col gap-3" style={{ animationDelay: "240ms" }}>
        <h2 className="text-sm font-semibold">Recent credit activity</h2>
        {entitlements.ledger.length === 0 ? (
          <p className="text-sm text-muted-foreground">No credit activity yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {entitlements.ledger.map((entry, index) => (
              <li
                key={`${entry.createdAt}-${index}`}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <span className="min-w-0">
                  <span className="block">{REASON_LABEL[entry.reason]}</span>
                  <span className="text-xs text-muted-foreground">
                    {entry.bucket === "monthly" ? "Monthly" : "Pack"} ·{" "}
                    {new Date(entry.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </span>
                <span className="font-medium tabular-nums">
                  {entry.delta > 0 ? `+${formatCredits(entry.delta)}` : formatCredits(entry.delta)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function statusLabel(status: "active" | "past_due" | "cancelled" | "expired" | null): string {
  if (status === "active") return "Active";
  if (status === "past_due") return "Past due, access continues until the period ends";
  if (status === "cancelled") return "Cancelled, access continues until the period ends";
  if (status === "expired") return "Expired";
  return "Free plan";
}
