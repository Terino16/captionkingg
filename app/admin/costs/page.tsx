import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { notFound, redirect } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR } from "@/lib/analytics/costs";
import { getAdminUserIds, getInternalApiSecret } from "@/lib/env";

export const instant = false;

function formatUsd(value: number): string {
  return `$${value.toFixed(4)}`;
}

function formatMinutes(seconds: number): string {
  return `${(seconds / 60).toFixed(1)} min`;
}

export default async function AdminCostsPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }
  if (!getAdminUserIds().has(userId)) {
    notFound();
  }

  const summary = await fetchQuery(api.events.getAdminCostSummary, {
    serverSecret: getInternalApiSecret(),
  });

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cost dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            AssemblyAI Universal-2 (${ASSEMBLYAI_UNIVERSAL_2_USD_PER_HOUR.toFixed(2)}/hr) plus Remotion Lambda render costs.
          </p>
        </div>
        <Link href="/projects" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Back to projects
        </Link>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground">Total estimated cost</p>
          <p className="mt-1 font-mono text-xl font-semibold">
            {formatUsd(summary.totals.totalCostUsd)}
          </p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground">Transcription</p>
          <p className="mt-1 font-mono text-xl font-semibold">
            {formatUsd(summary.totals.transcriptionCostUsd)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatMinutes(summary.totals.transcriptionSeconds)}
          </p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground">Lambda exports</p>
          <p className="mt-1 font-mono text-xl font-semibold">
            {formatUsd(summary.totals.lambdaCostUsd)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {summary.totals.exportsDone} done, {summary.totals.exportsFailed} failed
          </p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground">Active users</p>
          <p className="mt-1 font-mono text-xl font-semibold">
            {summary.byUser.length}
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">By day (UTC)</h2>
        {summary.byDay.length === 0 ? (
          <p className="text-sm text-muted-foreground">No usage events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Day</th>
                  <th className="px-4 py-2.5">Audio</th>
                  <th className="px-4 py-2.5">ASR cost</th>
                  <th className="px-4 py-2.5">Exports</th>
                  <th className="px-4 py-2.5">Lambda cost</th>
                  <th className="px-4 py-2.5">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-xs">
                {summary.byDay.map((row) => (
                  <tr key={row.day}>
                    <td className="px-4 py-2.5">{row.day}</td>
                    <td className="px-4 py-2.5">{formatMinutes(row.transcriptionSeconds)}</td>
                    <td className="px-4 py-2.5">{formatUsd(row.transcriptionCostUsd)}</td>
                    <td className="px-4 py-2.5">
                      {row.exportsDone} / {row.exportsFailed} err
                    </td>
                    <td className="px-4 py-2.5">{formatUsd(row.lambdaCostUsd)}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatUsd(row.totalCostUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">By user</h2>
        {summary.byUser.length === 0 ? (
          <p className="text-sm text-muted-foreground">No user events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">User ID</th>
                  <th className="px-4 py-2.5">Audio</th>
                  <th className="px-4 py-2.5">ASR cost</th>
                  <th className="px-4 py-2.5">Exports</th>
                  <th className="px-4 py-2.5">Lambda cost</th>
                  <th className="px-4 py-2.5">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-xs">
                {summary.byUser.map((row) => (
                  <tr key={row.userId}>
                    <td className="px-4 py-2.5">{row.userId}</td>
                    <td className="px-4 py-2.5">{formatMinutes(row.transcriptionSeconds)}</td>
                    <td className="px-4 py-2.5">{formatUsd(row.transcriptionCostUsd)}</td>
                    <td className="px-4 py-2.5">
                      {row.exportsDone} / {row.exportsFailed} err
                    </td>
                    <td className="px-4 py-2.5">{formatUsd(row.lambdaCostUsd)}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatUsd(row.totalCostUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
