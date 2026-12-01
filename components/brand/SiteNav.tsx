"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "@/components/account/AccountMenu";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { KingMark } from "@/components/brand/KingMark";
import { PlanCreditsChip } from "@/components/billing/PlanCreditsChip";
import { utcDayStartMs } from "@/lib/limits";
import { formatProjectUsage } from "@/lib/projects/format";

function isProjectEditor(pathname: string) {
  return /^\/projects\/[^/]+$/.test(pathname);
}

export function SiteNavFallback() {
  const pathname = usePathname();
  if (pathname === "/" || isProjectEditor(pathname)) return null;
  return (
    <header className="sticky top-0 z-40 flex min-h-12 items-center border-b border-border bg-background px-4 sm:px-6" />
  );
}

export function SiteNav() {
  const pathname = usePathname();
  if (pathname === "/" || isProjectEditor(pathname)) return null;

  const proof = pathname === "/dev/projects-proof";
  const showUsage = pathname === "/projects" || proof;

  return (
    <header className="sticky top-0 z-40 flex min-h-16 flex-col gap-2 border-b border-border bg-background px-3 py-2 text-foreground min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between min-[480px]:px-6">
      <Link
        href="/projects"
        id="king-nav-logo"
        aria-label="Caption King"
        className="w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <KingMark className="h-8 w-auto" />
      </Link>
      <div className="flex items-center justify-between gap-2 min-[480px]:justify-end sm:gap-3">
        {proof ? null : <PlanCreditsChip />}
        {showUsage ? proof ? <StaticUsageChip /> : <UsageChip /> : null}
        {proof ? (
          <span
            className="inline-flex size-8 items-center justify-center rounded-full bg-foreground text-xs font-medium text-background"
            aria-label="Account menu"
          >
            A
          </span>
        ) : (
          <AccountMenu />
        )}
      </div>
    </header>
  );
}

function UsageChip() {
  const usage = useQuery(api.projects.usageMine, { dayStartMs: utcDayStartMs() });
  if (usage === undefined) {
    return <span className="h-7 w-36 animate-pulse rounded-full bg-muted" aria-hidden="true" />;
  }
  const label = formatProjectUsage(usage.projectsCreatedToday, usage.projectLimit);
  return (
    <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-medium">
      {label}
    </span>
  );
}

function StaticUsageChip() {
  return (
    <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-medium">
      3 of 10 projects today
    </span>
  );
}
