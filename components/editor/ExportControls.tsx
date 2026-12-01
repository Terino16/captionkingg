"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Download, Loader2, RefreshCw, Upload } from "lucide-react";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { friendlyErrorMessage } from "@/lib/api/errorMessages";
import { creditsForExport } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 2000;

type RenderRow = {
  _id: string;
  status: "queued" | "rendering" | "done" | "failed";
  progress: number;
  error: string | null;
  renderMs: number | null;
  costUsd: number | null;
  outputSizeBytes: number | null;
};

export function useProjectRenders(projectId: string) {
  const renders = useQuery(api.renders.listForProject, { projectId });
  const latest: RenderRow | null = renders && renders.length > 0 ? (renders[0] ?? null) : null;
  const activeRenderId =
    latest && (latest.status === "queued" || latest.status === "rendering")
      ? latest._id
      : null;

  useEffect(() => {
    if (!activeRenderId) {
      return;
    }
    let stopped = false;
    const poll = () => {
      if (stopped) {
        return;
      }
      void fetch(`/api/renders/${activeRenderId}`, { cache: "no-store" });
    };
    poll();
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [activeRenderId]);

  return {
    latest,
    isActive: activeRenderId !== null,
  };
}

export type ExportStartIssue = {
  message: string;
  upgrade: boolean;
};

const UPGRADE_CODES = new Set([
  "NO_CREDITS",
  "DURATION_LIMIT",
  "DAILY_LIMIT",
  "ACTIVE_RENDER_LIMIT",
]);

export function exportIssueFromPayload(payload: unknown, fallback: string): ExportStartIssue {
  return {
    message: friendlyErrorMessage(payload, fallback),
    upgrade: UPGRADE_CODES.has(readErrorCode(payload) ?? ""),
  };
}

export function ExportButton({
  projectId,
  durationMs,
  isActive,
  starting,
  onStartStateChange,
  onStartError,
  onBeforeExport,
}: {
  projectId: string;
  durationMs: number;
  isActive: boolean;
  starting: boolean;
  onStartStateChange: (value: boolean) => void;
  onStartError: (issue: ExportStartIssue | null) => void;
  onBeforeExport: () => Promise<boolean>;
}) {
  const { credits } = useEntitlements();
  const cost = creditsForExport({ durationMs });
  const shortOnCredits = credits !== null && credits < cost;
  async function handleExport() {
    onStartError(null);
    onStartStateChange(true);
    try {
      const saved = await onBeforeExport();
      if (!saved) {
        onStartError({
          message: "Save your latest edits before exporting.",
          upgrade: false,
        });
        return;
      }
      const response = await fetch(`/api/projects/${projectId}/render`, {
        method: "POST",
      });
      const payload: unknown = await response.json();
      if (!response.ok || !isOkPayload(payload)) {
        onStartError(exportIssueFromPayload(payload, "Could not start export"));
      }
    } catch {
      onStartError({ message: "Could not start export", upgrade: false });
    } finally {
      onStartStateChange(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs text-muted-foreground sm:inline">
        {cost} {cost === 1 ? "credit" : "credits"}
        {credits === null ? "" : ` · ${credits} left`}
      </span>
      <Button
        type="button"
        size="sm"
        disabled={starting || isActive || shortOnCredits}
        onClick={() => void handleExport()}
      >
        {starting || isActive ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Upload className="h-3.5 w-3.5" />
        )}
        {starting ? "Starting" : isActive ? "Exporting" : "Export"}
      </Button>
    </div>
  );
}

export function ExportStatusBar({
  projectId,
  latest,
  starting,
  startError,
  onRetry,
}: {
  projectId: string;
  latest: RenderRow | null;
  starting: boolean;
  startError: ExportStartIssue | null;
  onRetry: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (!startError && !latest) {
    return null;
  }

  async function handleDownload(renderId: string) {
    setDownloading(true);
    setDownloadError(null);
    try {
      const response = await fetch(`/api/renders/${renderId}`, {
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (
        !response.ok ||
        !isOkPayload(payload) ||
        !isRecord(payload.data) ||
        typeof payload.data.downloadUrl !== "string"
      ) {
        setDownloadError(extractError(payload, "Could not prepare download"));
        return;
      }
      window.location.assign(payload.data.downloadUrl);
    } catch {
      setDownloadError("Could not prepare download");
    } finally {
      setDownloading(false);
    }
  }

  if (startError) {
    return (
      <div role="alert" className="flex min-w-0 items-center gap-2 text-xs">
        <span className="truncate text-destructive">{startError.message}</span>
        {startError.upgrade ? (
          <Link href="/pricing" className={cn(buttonVariants({ size: "xs", variant: "outline" }))}>
            Upgrade
          </Link>
        ) : null}
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={starting}
          onClick={onRetry}
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </Button>
      </div>
    );
  }

  if (!latest) {
    return null;
  }

  if (latest.status === "queued" || latest.status === "rendering") {
    const pct = Math.round(latest.progress * 100);
    return (
      <div
        role="status"
        data-project-id={projectId}
        className="flex min-w-0 items-center gap-2 text-xs"
      >
        <span className="shrink-0 font-medium">
          {latest.status === "queued" ? "Queued" : `Exporting ${pct}%`}
        </span>
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-foreground transition-[width] duration-300"
            style={{ width: `${Math.max(4, pct)}%` }}
          />
        </div>
      </div>
    );
  }

  if (latest.status === "failed") {
    return (
      <div role="alert" className="flex min-w-0 items-center gap-2 text-xs">
        <span className="max-w-40 truncate text-destructive">
          Export failed: {latest.error ?? "Unknown error"}
        </span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={starting}
          onClick={onRetry}
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </Button>
      </div>
    );
  }

  const metaParts: string[] = [];
  if (latest.renderMs !== null) {
    metaParts.push(`${(latest.renderMs / 1000).toFixed(1)}s`);
  }
  if (latest.outputSizeBytes !== null) {
    metaParts.push(`${(latest.outputSizeBytes / (1024 * 1024)).toFixed(1)} MB`);
  }
  if (latest.costUsd !== null) {
    metaParts.push(`$${latest.costUsd.toFixed(4)}`);
  }

  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      <span className="truncate text-muted-foreground">
        <span className="font-medium text-foreground">Export ready</span>
        {metaParts.length > 0 ? ` · ${metaParts.join(" · ")}` : ""}
        {downloadError ? ` · ${downloadError}` : ""}
      </span>
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="shrink-0"
        disabled={downloading}
        onClick={() => void handleDownload(latest._id)}
      >
        <Download className="h-3 w-3" />
        {downloading ? "Preparing" : "Download"}
      </Button>
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOkPayload(value: unknown): value is { ok: true; data: unknown } {
  return isRecord(value) && value.ok === true && "data" in value;
}

function extractError(payload: unknown, fallback: string): string {
  return friendlyErrorMessage(payload, fallback);
}

function readErrorCode(payload: unknown): string | null {
  if (!isRecord(payload) || payload.ok !== false || !isRecord(payload.error)) {
    return null;
  }
  return typeof payload.error.code === "string" ? payload.error.code : null;
}
