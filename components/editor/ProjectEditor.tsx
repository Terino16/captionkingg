"use client";

import Link from "next/link";
import { AccountMenu } from "@/components/account/AccountMenu";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import { useQuery } from "convex/react";
import { Redo2, Undo2 } from "lucide-react";
import { PlanCreditsChip } from "@/components/billing/PlanCreditsChip";
import { KingMark } from "@/components/brand/KingMark";
import { useKingLoader } from "@/components/brand/KingLoaderRoot";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { CaptionOverlay } from "@/components/editor/CaptionOverlay";
import { CaptionTimeline } from "@/components/editor/CaptionTimeline";
import {
  ExportButton,
  ExportStatusBar,
  exportIssueFromPayload,
  useProjectRenders,
  type ExportStartIssue,
} from "@/components/editor/ExportControls";
import { PreviewPlayer } from "@/components/editor/PreviewPlayer";
import { StyleTab } from "@/components/editor/StyleTab";
import { TemplatesTab } from "@/components/editor/TemplatesTab";
import { TextTab } from "@/components/editor/TextTab";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { friendlyErrorMessage } from "@/lib/api/errorMessages";
import { humanFailureReason } from "@/lib/projects/status";
import {
  createEditorState,
  editorReducer,
  getCaptionTrack,
  templateIdForTimeline,
} from "@/lib/editor/reducer";
import { compositionMeta } from "@/lib/timeline/compositionMeta";
import { parseTemplateOverrides } from "@/lib/timeline/overrides";
import { Timeline, type Timeline as TimelineData } from "@/lib/timeline/schema";
import { resolveTemplate, type TemplateId } from "@/remotion/resolveTemplate";

type EditorTab = "templates" | "text";
type SaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

const AUTOSAVE_DEBOUNCE_MS = 800;
const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000;
const MIN_REFRESH_DELAY_MS = 10_000;

export function ProjectEditor({ projectId }: { projectId: string }) {
  const project = useQuery(api.projects.getMine, { projectId });
  useKingLoader(project === undefined);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const isTranscribing = project?.status === "transcribing";

  useEffect(() => {
    if (!isTranscribing) {
      return;
    }
    let stopped = false;
    const sync = () => {
      if (stopped) {
        return;
      }
      void fetch(`/api/projects/${projectId}/sync-transcript`, {
        method: "POST",
      });
    };
    sync();
    const timer = window.setInterval(sync, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [isTranscribing, projectId]);

  async function handleRetry() {
    setRetrying(true);
    setRetryError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/retry`, {
        method: "POST",
      });
      const payload: unknown = await response.json();
      if (!isOkResponse(payload)) {
        setRetryError(
          extractErrorMessage(payload, "Could not retry transcription"),
        );
      }
    } catch {
      setRetryError("Could not retry transcription");
    } finally {
      setRetrying(false);
    }
  }

  if (project === undefined) {
    return <div className="flex flex-1" />;
  }

  if (project === null) {
    return (
      <EditorShell title="Not found">
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Project not found</h1>
          <p className="text-sm text-muted-foreground">
            This project does not exist or you do not have access to it.
          </p>
          <Link href="/projects" className={buttonVariants({ variant: "outline" })}>
            Back to projects
          </Link>
        </div>
      </EditorShell>
    );
  }

  if (project.status === "transcribing") {
    return (
      <EditorShell title={project.title}>
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Transcribing your video</h1>
          <p className="text-sm text-muted-foreground">
            Captions are being generated. This page will open the editor as soon as transcription finishes.
          </p>
          <Link href="/projects" className={buttonVariants({ variant: "outline" })}>
            Back to projects
          </Link>
        </div>
      </EditorShell>
    );
  }

  if (project.status === "failed") {
    return (
      <EditorShell title={project.title}>
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Transcription failed</h1>
          <p className="text-sm text-destructive">
            {retryError ?? humanFailureReason(project.error)}
          </p>
          <div className="flex items-center gap-3">
            <Button type="button" disabled={retrying} onClick={() => void handleRetry()}>
              {retrying ? "Retrying" : "Retry"}
            </Button>
            <Link href="/projects" className={buttonVariants({ variant: "outline" })}>
              Back to projects
            </Link>
          </div>
        </div>
      </EditorShell>
    );
  }

  if (project.status !== "ready") {
    return (
      <EditorShell title={project.title}>
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Video is still preparing</h1>
          <p className="text-sm text-muted-foreground">
            This video is still uploading. Return to your projects list to check progress.
          </p>
          <Link href="/projects" className={buttonVariants({ variant: "outline" })}>
            Back to projects
          </Link>
        </div>
      </EditorShell>
    );
  }

  const parsed = Timeline.safeParse(project.timeline);
  if (!parsed.success) {
    return (
      <EditorShell title={project.title}>
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold">Timeline could not be loaded</h1>
          <p className="text-sm text-muted-foreground">
            The saved timeline for this project is invalid.
          </p>
          <Link href="/projects" className={buttonVariants({ variant: "outline" })}>
            Back to projects
          </Link>
        </div>
      </EditorShell>
    );
  }

  return (
    <ReadyEditor
      projectId={project._id}
      title={project.title}
      serverTimeline={parsed.data}
      serverRevision={project.revision}
    />
  );
}

function ReadyEditor({
  projectId,
  title,
  serverTimeline,
  serverRevision,
}: {
  projectId: string;
  title: string;
  serverTimeline: TimelineData;
  serverRevision: number;
}) {
  const [state, dispatch] = useReducer(
    editorReducer,
    serverTimeline,
    createEditorState,
  );
  const [activeTab, setActiveTab] = useState<EditorTab>("templates");
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [focusLineRequest, setFocusLineRequest] = useState<{
    lineId: string;
    seq: number;
  } | null>(null);
  const [startingExport, setStartingExport] = useState(false);
  const [exportStartError, setExportStartError] = useState<ExportStartIssue | null>(null);
  const entitlements = useEntitlements();
  const showPreviewWatermark =
    entitlements.plan === "free" && (!entitlements.loading || entitlements.fromCache);
  const [emphasisLoading, setEmphasisLoading] = useState(false);
  const [emphasisError, setEmphasisError] = useState<string | null>(null);
  const [emphasisNote, setEmphasisNote] = useState<string | null>(null);

  const { latest: latestRender, isActive: renderActive } =
    useProjectRenders(projectId);

  const playerRef = useRef<PlayerRef | null>(null);
  const currentFrameRef = useRef(0);
  const selectedLineIdRef = useRef<string | null>(null);
  const revisionRef = useRef(serverRevision);
  const lastSavedRef = useRef<TimelineData>(serverTimeline);
  const latestTimelineRef = useRef<TimelineData>(state.present);
  const saveInFlightRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Fetch presigned source video URL and refetch shortly before it expires.
  const fetchSourceUrl = useCallback(async (): Promise<number | null> => {
    try {
      const response = await fetch(`/api/projects/${projectId}/source-url`, {
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (!isOkResponse(payload) || !isSourceUrlData(payload.data)) {
        setSourceError(
          extractErrorMessage(payload, "Could not load source video"),
        );
        return null;
      }
      setSourceUrl(payload.data.url);
      setSourceError(null);
      return payload.data.expiresAt;
    } catch {
      setSourceError("Could not load source video");
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    let refreshTimer: number | null = null;

    const load = async () => {
      const expiresAt = await fetchSourceUrl();
      if (!active || expiresAt === null) {
        return;
      }
      const delay = Math.max(
        MIN_REFRESH_DELAY_MS,
        expiresAt - Date.now() - REFRESH_BEFORE_EXPIRY_MS,
      );
      refreshTimer = window.setTimeout(() => {
        void load();
      }, delay);
    };

    void load();

    return () => {
      active = false;
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
    };
  }, [fetchSourceUrl]);

  // Persist timeline with revision check and single-flight serialization.
  const flushSave = useCallback(async (): Promise<boolean> => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (saveInFlightRef.current) {
      return false;
    }
    saveInFlightRef.current = true;
    try {
      while (latestTimelineRef.current !== lastSavedRef.current) {
        const timelineToSave = latestTimelineRef.current;
        setSaveStatus("saving");
        setSaveError(null);

        const response = await fetch(`/api/projects/${projectId}/timeline`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision: revisionRef.current,
            timeline: timelineToSave,
          }),
        });
        const payload: unknown = await response.json();

        if (response.status === 409) {
          setSaveStatus("conflict");
          setSaveError(
            extractErrorMessage(
              payload,
              "This project was updated elsewhere. Reload to get the latest version.",
            ),
          );
          return false;
        }

        if (
          !response.ok ||
          !isOkResponse(payload) ||
          !isSaveResult(payload.data)
        ) {
          setSaveStatus("error");
          setSaveError(extractErrorMessage(payload, "Could not save changes"));
          return false;
        }

        revisionRef.current = payload.data.revision;
        lastSavedRef.current = timelineToSave;
      }
      setSaveStatus("saved");
      return true;
    } catch {
      setSaveStatus("error");
      setSaveError("Could not save changes");
      return false;
    } finally {
      saveInFlightRef.current = false;
    }
  }, [projectId]);

  // Debounced autosave whenever timeline changes.
  useEffect(() => {
    latestTimelineRef.current = state.present;
    if (state.present === lastSavedRef.current) {
      return;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [flushSave, state.present]);

  useEffect(() => {
    currentFrameRef.current = currentFrame;
  }, [currentFrame]);

  useEffect(() => {
    selectedLineIdRef.current = selectedLineId;
  }, [selectedLineId]);

  // Global keyboard shortcuts (disabled while typing in inputs).
  useEffect(() => {
    const fps = state.present.fps;
    const maxFrame = Math.max(0, compositionMeta(state.present).durationInFrames - 1);

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === "z" && !event.shiftKey) {
          event.preventDefault();
          dispatch({ type: "UNDO" });
        } else if (
          (key === "z" && event.shiftKey) ||
          (key === "y" && !event.metaKey)
        ) {
          event.preventDefault();
          dispatch({ type: "REDO" });
        }
        return;
      }

      if (event.altKey) {
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        playerRef.current?.toggle();
        return;
      }

      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = event.shiftKey ? fps : 1;
        const delta = event.key === "ArrowLeft" ? -step : step;
        const nextFrame = Math.max(
          0,
          Math.min(maxFrame, currentFrameRef.current + delta),
        );
        currentFrameRef.current = nextFrame;
        setCurrentFrame(nextFrame);
        playerRef.current?.seekTo(nextFrame);
        return;
      }

      if (event.key === "Enter" && selectedLineIdRef.current) {
        event.preventDefault();
        const lineId = selectedLineIdRef.current;
        setActiveTab("text");
        setFocusLineRequest((prev) => ({
          lineId,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [state.present]);

  const handleSeekMs = useCallback(
    (timeMs: number) => {
      const frame = Math.max(
        0,
        Math.round((timeMs / 1000) * state.present.fps),
      );
      setCurrentFrame(frame);
      playerRef.current?.seekTo(frame);
    },
    [state.present.fps],
  );

  function handleReloadLatest() {
    revisionRef.current = serverRevision;
    lastSavedRef.current = serverTimeline;
    setSaveStatus("idle");
    setSaveError(null);
    dispatch({ type: "HYDRATE", timeline: serverTimeline });
  }

  const runAutoEmphasis = useCallback(async (amount?: string) => {
    setEmphasisLoading(true);
    setEmphasisError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/auto-emphasis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, repick: true }),
      });
      const payload: unknown = await response.json();
      if (
        !response.ok ||
        !isOkResponse(payload) ||
        !isAutoEmphasisData(payload.data)
      ) {
        setEmphasisError(
          extractErrorMessage(payload, "Could not run auto emphasis"),
        );
        return;
      }
      dispatch({
        type: "APPLY_EMPHASIS",
        importantIds: payload.data.importantIds,
        emphasis: payload.data.emphasis,
      });
      const fallback = payload.data.emphasis.fallbackChain?.[0];
      setEmphasisNote(
        payload.data.emphasis.source === "ai"
          ? "Re-picked with AI. Undo with Cmd+Z"
          : fallback
            ? `Re-picked with rules. Used fallback. ${fallback.reason}`
            : "Re-picked with rules. Undo with Cmd+Z",
      );
    } catch {
      setEmphasisError("Could not run auto emphasis");
    } finally {
      setEmphasisLoading(false);
    }
  }, [projectId]);

  const handleSelectTemplate = useCallback((nextTemplateId: TemplateId) => {
    dispatch({ type: "SET_TEMPLATE", templateId: nextTemplateId });
  }, []);

  const captionTrack = getCaptionTrack(state.present);
  const templateId = templateIdForTimeline(state.present);
  const baseTemplate = resolveTemplate(templateId);
  const overrides = captionTrack
    ? parseTemplateOverrides(captionTrack.templateOverrides)
    : {};
  const fontSizePx = overrides.fontSizePx ?? baseTemplate.font.sizePx;
  const yPct = overrides.yPct ?? baseTemplate.layout.yPct;
  const currentTimeMs = (currentFrame / state.present.fps) * 1000;
  const fontSizeDraggingRef = useRef(false);

  function stepFontSize(delta: number) {
    const next = Math.max(36, Math.min(120, fontSizePx + delta));
    dispatch({
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { fontSizePx: next },
    });
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <header className="relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-border px-3 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            href="/projects"
            id="king-nav-logo"
            aria-label="Projects"
            className="shrink-0"
          >
            <KingMark className="h-7 w-auto" />
          </Link>
          <h1 className="truncate text-sm font-semibold">{title}</h1>
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 max-w-[42vw]">
          <ExportStatusBar
            projectId={projectId}
            latest={latestRender}
            starting={startingExport}
            startError={exportStartError}
            onRetry={() => {
              void (async () => {
                setExportStartError(null);
                setStartingExport(true);
                try {
                  const saved = await flushSave();
                  if (!saved) {
                    setExportStartError({
                      message: "Save your latest edits before exporting.",
                      upgrade: false,
                    });
                    return;
                  }
                  const response = await fetch(`/api/projects/${projectId}/render`, {
                    method: "POST",
                  });
                  const payload: unknown = await response.json();
                  if (!response.ok || !isOkResponse(payload)) {
                    setExportStartError(
                      exportIssueFromPayload(payload, "Could not start export"),
                    );
                  }
                } catch {
                  setExportStartError({ message: "Could not start export", upgrade: false });
                } finally {
                  setStartingExport(false);
                }
              })();
            }}
          />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={state.past.length === 0}
              onClick={() => dispatch({ type: "UNDO" })}
              aria-label="Undo"
              title="Undo (Cmd/Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={state.future.length === 0}
              onClick={() => dispatch({ type: "REDO" })}
              aria-label="Redo"
              title="Redo (Shift+Cmd/Ctrl+Z)"
            >
              <Redo2 className="h-4 w-4" />
            </Button>
          </div>

          <SaveIndicator
            status={saveStatus}
            error={saveError}
            onRetry={() => void flushSave()}
            onReload={handleReloadLatest}
          />

          <PlanCreditsChip />
          <ExportButton
            projectId={projectId}
            durationMs={state.present.durationMs}
            isActive={renderActive}
            starting={startingExport}
            onStartStateChange={setStartingExport}
            onStartError={setExportStartError}
            onBeforeExport={flushSave}
          />
          <AccountMenu />
        </div>
      </header>

      <main className="flex flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden">
        <section className="order-2 flex w-full shrink-0 flex-col border-b border-border lg:order-1 lg:min-h-0 lg:w-[320px] lg:border-b-0 lg:border-r xl:w-[340px]">
          {captionTrack ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <StyleTab
                track={captionTrack}
                dispatch={dispatch}
                onRepick={() =>
                  void runAutoEmphasis(captionTrack.emphasis?.amount ?? "balanced")
                }
                repickLoading={emphasisLoading}
                emphasisNote={emphasisNote ?? emphasisError}
              />
            </div>
          ) : null}
        </section>

        <section className="order-1 flex min-w-0 flex-col bg-muted/30 lg:order-2 lg:min-h-0 lg:flex-1">
          <div
            className="flex h-[58vh] w-full items-center justify-center p-3 sm:p-4 lg:h-auto lg:min-h-0 lg:flex-1"
            style={{ containerType: "size" }}
          >
            {sourceError ? (
              <div className="flex flex-col items-center gap-3 text-center">
                <p className="text-sm text-destructive">{sourceError}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void fetchSourceUrl()}
                >
                  Retry loading video
                </Button>
              </div>
            ) : sourceUrl ? (
              <PreviewPlayer
                fill
                timeline={state.present}
                template={templateId}
                videoSrc={sourceUrl}
                watermark={showPreviewWatermark}
                playerRef={playerRef}
                onFrameChange={setCurrentFrame}
                overlay={
                  captionTrack ? (
                    <CaptionOverlay
                      anchor={baseTemplate.layout.anchor}
                      yPct={yPct}
                      defaultYPct={baseTemplate.layout.yPct}
                      onChangeYPct={(nextYPct, recordHistory) =>
                        dispatch({
                          type: "SET_TEMPLATE_OVERRIDES",
                          patch: { yPct: nextYPct },
                          recordHistory,
                        })
                      }
                    />
                  ) : null
                }
              />
            ) : (
              <div className="aspect-[9/16] h-full max-h-full w-auto rounded-lg bg-black" />
            )}
          </div>

          {captionTrack ? (
            <div className="flex shrink-0 flex-col gap-3 px-3 pb-3 sm:px-4 sm:pb-4">
              <div className="mx-auto flex w-full max-w-md items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label="Decrease text size"
                  disabled={fontSizePx <= 36}
                  onClick={() => stepFontSize(-2)}
                >
                  A-
                </Button>
                <input
                  type="range"
                  aria-label="Caption text size"
                  min={36}
                  max={120}
                  step={2}
                  value={fontSizePx}
                  onPointerDown={() => {
                    fontSizeDraggingRef.current = false;
                  }}
                  onChange={(event) => {
                    const recordHistory = !fontSizeDraggingRef.current;
                    fontSizeDraggingRef.current = true;
                    dispatch({
                      type: "SET_TEMPLATE_OVERRIDES",
                      patch: { fontSizePx: Number(event.target.value) },
                      recordHistory,
                    });
                  }}
                  onPointerUp={() => {
                    fontSizeDraggingRef.current = false;
                  }}
                  className="min-w-0 flex-1 accent-foreground"
                />
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label="Increase text size"
                  disabled={fontSizePx >= 120}
                  onClick={() => stepFontSize(2)}
                >
                  A+
                </Button>
                <span className="w-9 text-right font-mono text-[11px] text-muted-foreground">
                  {fontSizePx}px
                </span>
              </div>
              <CaptionTimeline
                track={captionTrack}
                durationMs={state.present.durationMs}
                currentTimeMs={currentTimeMs}
                selectedLineId={selectedLineId}
                onSelectLine={setSelectedLineId}
                onSeekMs={handleSeekMs}
                onChangeLineTiming={({ lineId, startMs, endMs, recordHistory }) =>
                  dispatch({
                    type: "SET_LINE_TIMING",
                    lineId,
                    startMs,
                    endMs,
                    recordHistory,
                  })
                }
              />
            </div>
          ) : null}
        </section>

        <section className="order-3 flex min-h-[70vh] w-full flex-col border-t border-border lg:min-h-0 lg:w-[440px] lg:shrink-0 lg:border-t-0 lg:border-l xl:w-[480px]">
          <div
            role="tablist"
            aria-label="Editor panels"
            className="flex shrink-0 border-b border-border px-4 sm:px-6"
          >
            {(
              [
                { id: "templates", label: "Templates" },
                { id: "text", label: "Text" },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                    selected
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4 sm:p-5">
            {activeTab === "templates" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <TemplatesTab
                  selectedId={templateId}
                  onSelect={handleSelectTemplate}
                  selectedFontId={overrides.fontId}
                  onSelectFont={(fontId) =>
                    dispatch({
                      type: "SET_TEMPLATE_OVERRIDES",
                      patch: { fontId },
                    })
                  }
                />
                {emphasisNote ? (
                  <p className="text-xs text-muted-foreground">{emphasisNote}</p>
                ) : null}
                {emphasisError ? (
                  <p className="text-xs text-destructive">{emphasisError}</p>
                ) : null}
              </div>
            ) : null}

            {activeTab === "text" && captionTrack ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <TextTab
                  track={captionTrack}
                  currentTimeMs={currentTimeMs}
                  selectedLineId={selectedLineId}
                  focusLineRequest={focusLineRequest}
                  onSelectLine={setSelectedLineId}
                  onSeekMs={handleSeekMs}
                  dispatch={dispatch}
                  onAutoEmphasis={() =>
                    void runAutoEmphasis(captionTrack.emphasis?.amount ?? "balanced")
                  }
                  emphasisLoading={emphasisLoading}
                  emphasisError={emphasisError}
                  emphasisNote={emphasisNote}
                />
              </div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  );
}

function SaveIndicator({
  status,
  error,
  onRetry,
  onReload,
}: {
  status: SaveStatus;
  error: string | null;
  onRetry: () => void;
  onReload: () => void;
}) {
  if (status === "saving") {
    return (
      <span className="text-xs text-muted-foreground" role="status">
        Saving...
      </span>
    );
  }
  if (status === "saved") {
    return (
      <span className="text-xs text-muted-foreground" role="status">
        Saved
      </span>
    );
  }
  if (status === "conflict") {
    return (
      <div className="flex items-center gap-2" role="alert">
        <span className="hidden text-xs text-destructive sm:inline">
          {error ?? "Updated elsewhere"}
        </span>
        <Button type="button" size="xs" variant="outline" onClick={onReload}>
          Reload latest
        </Button>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="flex items-center gap-2" role="alert">
        <span className="hidden text-xs text-destructive sm:inline">
          {error ?? "Save failed"}
        </span>
        <Button type="button" size="xs" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }
  return null;
}

function EditorShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 items-center gap-4 border-b border-border px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/projects" aria-label="Projects" className="shrink-0">
            <KingMark className="h-7 w-auto" />
          </Link>
          <span className="truncate text-sm font-medium">{title}</span>
        </div>
      </header>
      {children}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOkResponse(value: unknown): value is { ok: true; data: unknown } {
  return isRecord(value) && value.ok === true && "data" in value;
}

function isSourceUrlData(
  value: unknown,
): value is { url: string; expiresAt: number } {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    typeof value.expiresAt === "number"
  );
}

function isSaveResult(value: unknown): value is { revision: number } {
  return isRecord(value) && typeof value.revision === "number";
}

function isAutoEmphasisData(value: unknown): value is {
  importantIds: string[];
  emphasis: {
    source: "rules" | "ai";
    provider?: string;
    model?: string;
    hash: string;
    at: number;
    amount: "off" | "light" | "balanced" | "heavy";
    fallbackChain?: { model: string; reason: string }[];
  };
} {
  if (!isRecord(value) || !Array.isArray(value.importantIds) || !isRecord(value.emphasis)) {
    return false;
  }
  const emphasis = value.emphasis;
  if (
    (emphasis.source !== "rules" && emphasis.source !== "ai") ||
    typeof emphasis.hash !== "string" ||
    typeof emphasis.at !== "number" ||
    (emphasis.amount !== "off" &&
      emphasis.amount !== "light" &&
      emphasis.amount !== "balanced" &&
      emphasis.amount !== "heavy")
  ) {
    return false;
  }
  return value.importantIds.every((item) => typeof item === "string");
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  return friendlyErrorMessage(payload, fallback);
}
