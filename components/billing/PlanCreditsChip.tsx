"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { PLANS, formatCredits } from "@/lib/billing/plans";
import { useEntitlements } from "./BillingProvider";

export function PlanCreditsChip() {
  const { isSignedIn } = useAuth();
  const { plan, credits, loading } = useEntitlements();
  if (!isSignedIn) {
    return null;
  }
  if (loading && credits === null) {
    return <span className="h-7 w-28 animate-pulse rounded-full bg-muted" aria-hidden="true" />;
  }
  const label = `${PLANS[plan].name} · ${formatCredits(credits ?? 0)} credits`;
  return (
    <Link
      href="/billing"
      className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-medium hover:bg-muted/70"
    >
      {label}
    </Link>
  );
}
