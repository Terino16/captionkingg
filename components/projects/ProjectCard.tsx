"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MoreVertical, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDuration, formatRelativeUploadDate } from "@/lib/projects/format";
import {
  canOpenEditor,
  mapProjectStatus,
  statusLabel,
  type DisplayStatus,
  type StoredProjectStatus,
} from "@/lib/projects/status";
import { templateDisplayName } from "@/lib/projects/templateName";
import { cn } from "cn";

export type LibraryProject = {
  id: string;
  title: string;
  status: StoredProjectStatus;
  createdAtMs: number;
  durationMs: number | null;
  templateId: string | null;
  thumbnailUrl: string | null;
  hasExport: boolean;
  error: string | null;
};

const BADGE_VARIANT: Record<
  DisplayStatus["kind"],
  "default" | "secondary" | "destructive" | "outline"
> = {
  uploading: "secondary",
  transcribing: "outline",
  ready: "default",
  exported: "secondary",
  failed: "destructive",
  stuck: "outline",
};

export function ProjectCard(props: {
  project: LibraryProject;
  nowMs: number;
  uploadPercent: number | null;
  uploadFailed: boolean;
  retrying: boolean;
  busy: boolean;
  onRename: () => void;
  onDelete: () => void;
  onRetryUpload: () => void;
  onRetryTranscription: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const display = mapProjectStatus({
    status: props.project.status,
    createdAtMs: props.project.createdAtMs,
    nowMs: props.nowMs,
    hasExport: props.project.hasExport,
    uploadPercent: props.uploadPercent,
    uploadFailed: props.uploadFailed,
    error: props.project.error,
  });
  const label = statusLabel(display);
  const open = canOpenEditor(display);
  const duration = formatDuration(props.project.durationMs);
  const when = formatRelativeUploadDate(props.project.createdAtMs, props.nowMs);
  const template = templateDisplayName(props.project.templateId);
  const meta = [duration, when, template].filter((part): part is string => Boolean(part));

  return (
    <article
      className={cn(
        "relative flex h-full min-w-0 flex-col rounded-xl border border-border bg-card shadow-sm",
        menuOpen && "z-40",
      )}
    >
      {open ? (
        <Link
          href={`/projects/${props.project.id}`}
          aria-label={`Open ${props.project.title}`}
          className="absolute inset-0 z-10 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
      ) : null}
      <div className="relative aspect-[9/16] overflow-hidden rounded-t-xl bg-muted">
        <Thumbnail url={props.project.thumbnailUrl} />
        <div className="pointer-events-none absolute left-3 top-3 z-20">
          <Badge variant={BADGE_VARIANT[display.kind]} aria-label={`Status: ${label}`}>
            {label}
          </Badge>
        </div>
        {display.kind === "uploading" ? (
          <div
            className="pointer-events-none absolute inset-x-3 bottom-3 z-20 h-1.5 overflow-hidden rounded-full bg-white/80"
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={display.percent ?? undefined}
          >
            <div
              className={cn("h-full bg-foreground", display.percent === null && "w-1/3 animate-pulse")}
              style={display.percent === null ? undefined : { width: `${display.percent}%` }}
            />
          </div>
        ) : null}
      </div>
      <div className="relative z-20 flex flex-col gap-2 p-3 pointer-events-none">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{props.project.title}</h3>
          <div className="pointer-events-auto">
            <CardMenu
              title={props.project.title}
              editHref={open ? `/projects/${props.project.id}` : null}
              onRename={props.onRename}
              onDelete={props.onDelete}
              onOpenChange={setMenuOpen}
            />
          </div>
        </div>
        {meta.length > 0 ? (
          <p className="truncate text-xs text-muted-foreground">{meta.join(" · ")}</p>
        ) : null}
        {open ? (
          <div className="pointer-events-auto">
            <Link
              href={`/projects/${props.project.id}`}
              className={buttonVariants({ size: "sm" })}
            >
              Edit
            </Link>
          </div>
        ) : null}
        {display.kind === "stuck" ? (
          <div className="pointer-events-auto flex flex-wrap gap-2">
            <p className="w-full text-xs text-muted-foreground">Upload did not finish.</p>
            <Button type="button" size="sm" disabled={props.busy} onClick={props.onRetryUpload}>
              Retry
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={props.onDelete}>
              Delete
            </Button>
          </div>
        ) : null}
        {display.kind === "failed" ? (
          <div className="pointer-events-auto flex flex-col items-start gap-2">
            <p className="text-xs text-destructive">{display.reason}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={props.retrying || props.busy}
              onClick={props.onRetryTranscription}
            >
              {props.retrying ? "Retrying" : "Retry transcription"}
            </Button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function Thumbnail(props: { url: string | null }) {
  if (!props.url) {
    return <ThumbnailFallback />;
  }
  return <ThumbnailImage key={props.url} url={props.url} />;
}

function ThumbnailImage(props: { url: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return <ThumbnailFallback />;
  }
  return (
    // The browser loads the short-lived signed URL directly. Optimizing it through Next would proxy the file.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={props.url}
      alt=""
      className="h-full w-full object-cover"
      onError={() => setBroken(true)}
    />
  );
}

function ThumbnailFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-neutral-200 to-neutral-300">
      <span className="flex size-12 items-center justify-center rounded-full bg-white/80 text-neutral-700 shadow-sm">
        <Play className="size-5 translate-x-0.5" aria-hidden="true" />
      </span>
    </div>
  );
}

function CardMenu(props: {
  title: string;
  editHref: string | null;
  onRename: () => void;
  onDelete: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const renameRef = useRef<HTMLButtonElement>(null);
  const onOpenChangeRef = useRef(props.onOpenChange);
  onOpenChangeRef.current = props.onOpenChange;

  useEffect(() => {
    onOpenChangeRef.current(open);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    renameRef.current?.focus();
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Actions for ${props.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="bg-background/80"
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVertical aria-hidden="true" />
      </Button>
      {open ? (
        <div
          role="menu"
          aria-label={`Actions for ${props.title}`}
          className="absolute right-0 z-30 mt-1 w-36 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {props.editHref ? (
            <Link
              href={props.editHref}
              role="menuitem"
              className="flex w-full rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setOpen(false)}
            >
              Edit
            </Link>
          ) : null}
          <button
            ref={renameRef}
            type="button"
            role="menuitem"
            className="flex w-full rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setOpen(false);
              props.onRename();
            }}
          >
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full rounded-md px-2 py-1.5 text-left text-sm text-destructive outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setOpen(false);
              props.onDelete();
            }}
          >
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" aria-hidden="true">
      <div className="aspect-[9/16] animate-pulse bg-muted" />
      <div className="flex flex-col gap-2 p-3">
        <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
