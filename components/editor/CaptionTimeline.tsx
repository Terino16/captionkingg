"use client";

import { useMemo, useRef, useState } from "react";
import { ZoomIn } from "lucide-react";
import { visibleWindows } from "@/lib/captions/display";
import type { CaptionTrack } from "@/lib/timeline/schema";

type DragEdge = "start" | "end";

type ActiveDrag = {
  lineId: string;
  edge: DragEdge;
  hasRecorded: boolean;
};

function formatRulerTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function CaptionTimeline({
  track,
  durationMs,
  currentTimeMs,
  selectedLineId,
  onSelectLine,
  onSeekMs,
  onChangeLineTiming,
}: {
  track: CaptionTrack;
  durationMs: number;
  currentTimeMs: number;
  selectedLineId: string | null;
  onSelectLine: (lineId: string) => void;
  onSeekMs: (timeMs: number) => void;
  onChangeLineTiming: (input: {
    lineId: string;
    startMs?: number;
    endMs?: number;
    recordHistory: boolean;
  }) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const dragRef = useRef<ActiveDrag | null>(null);

  const safeDurationMs = Math.max(1000, durationMs);
  const wordsById = useMemo(
    () => new Map(track.words.map((word) => [word.id, word])),
    [track.words],
  );
  const windows = useMemo(() => visibleWindows(track.lines), [track.lines]);

  const activeLineId = useMemo(() => {
    const index = windows.findIndex(
      (window) => currentTimeMs >= window.startMs && currentTimeMs < window.endMs,
    );
    return index >= 0 ? (track.lines[index]?.id ?? null) : null;
  }, [currentTimeMs, track.lines, windows]);

  const ticks = useMemo(() => {
    const stepMs =
      safeDurationMs / zoom <= 8000
        ? 1000
        : safeDurationMs / zoom <= 20000
          ? 2000
          : 5000;
    const result: number[] = [];
    for (let ms = 0; ms <= safeDurationMs; ms += stepMs) {
      result.push(ms);
    }
    return result;
  }, [safeDurationMs, zoom]);

  function msFromClientX(clientX: number): number | null {
    const area = trackAreaRef.current;
    if (!area) {
      return null;
    }
    const rect = area.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * safeDurationMs);
  }

  function handleRulerPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbingRef.current = true;
    const ms = msFromClientX(event.clientX);
    if (ms !== null) {
      onSeekMs(ms);
    }
  }

  function handleRulerPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) {
      return;
    }
    const ms = msFromClientX(event.clientX);
    if (ms !== null) {
      onSeekMs(ms);
    }
  }

  function handleRulerPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    scrubbingRef.current = false;
  }

  function startEdgeDrag(
    event: React.PointerEvent<HTMLDivElement>,
    lineId: string,
    edge: DragEdge,
  ) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onSelectLine(lineId);
    dragRef.current = { lineId, edge, hasRecorded: false };
  }

  function moveEdgeDrag(event: React.PointerEvent<HTMLDivElement>) {
    const active = dragRef.current;
    if (!active) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const ms = msFromClientX(event.clientX);
    if (ms === null) {
      return;
    }
    const recordHistory = !active.hasRecorded;
    active.hasRecorded = true;
    if (active.edge === "start") {
      onChangeLineTiming({
        lineId: active.lineId,
        startMs: ms,
        recordHistory,
      });
    } else {
      onChangeLineTiming({
        lineId: active.lineId,
        endMs: ms,
        recordHistory,
      });
    }
  }

  function endEdgeDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) {
      return;
    }
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  }

  const playheadPct = Math.max(
    0,
    Math.min(100, (currentTimeMs / safeDurationMs) * 100),
  );

  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border border-border bg-background p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">
          Caption timeline
        </span>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <ZoomIn className="h-3.5 w-3.5" />
          <span className="sr-only">Timeline zoom</span>
          <input
            type="range"
            aria-label="Timeline zoom"
            min={1}
            max={6}
            step={0.5}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            className="w-20 accent-foreground"
          />
          <span className="w-7 text-right font-mono">{zoom}x</span>
        </label>
      </div>

      <div className="w-full overflow-x-auto pb-1">
        <div
          ref={trackAreaRef}
          className="relative select-none"
          style={{ width: `${zoom * 100}%`, minWidth: "100%" }}
        >
          {/* Ruler */}
          <div
            role="slider"
            aria-label="Timeline scrubber"
            aria-valuemin={0}
            aria-valuemax={safeDurationMs}
            aria-valuenow={Math.round(currentTimeMs)}
            tabIndex={0}
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            onPointerUp={handleRulerPointerUp}
            onPointerCancel={handleRulerPointerUp}
            className="relative h-6 cursor-pointer touch-none border-b border-border"
          >
            {ticks.map((ms) => {
              const leftPct = (ms / safeDurationMs) * 100;
              return (
                <div
                  key={ms}
                  className="pointer-events-none absolute top-0 flex flex-col items-start"
                  style={{ left: `${leftPct}%` }}
                >
                  <div className="h-2 w-px bg-border" />
                  <span className="mt-0.5 -translate-x-1/2 pl-2 font-mono text-[10px] text-muted-foreground">
                    {formatRulerTime(ms)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Caption blocks track */}
          <div className="relative mt-2 h-12 rounded-md bg-muted/50">
            {track.lines.map((line) => {
              const leftPct = (line.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(
                0.8,
                ((line.endMs - line.startMs) / safeDurationMs) * 100,
              );
              const isPlaying = line.id === activeLineId;
              const isSelected = line.id === selectedLineId;
              const label = line.wordIds
                .map((id) => wordsById.get(id)?.text ?? "")
                .filter(Boolean)
                .join(" ");

              return (
                <div
                  key={line.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Caption line: ${label}`}
                  onClick={() => {
                    onSelectLine(line.id);
                    onSeekMs(line.startMs);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectLine(line.id);
                      onSeekMs(line.startMs);
                    }
                  }}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                  }}
                  className={`group absolute bottom-1 top-1 flex items-center overflow-hidden rounded-md border px-2 text-left text-[11px] transition-colors cursor-pointer ${
                    isSelected
                      ? "z-20 border-foreground bg-foreground text-background"
                      : isPlaying
                        ? "z-10 border-amber-500 bg-amber-500/20 text-foreground"
                        : "border-border bg-background text-foreground hover:border-foreground/50"
                  }`}
                >
                  {/* Left trim handle */}
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Adjust line start"
                    onPointerDown={(event) =>
                      startEdgeDrag(event, line.id, "start")
                    }
                    onPointerMove={moveEdgeDrag}
                    onPointerUp={endEdgeDrag}
                    onPointerCancel={endEdgeDrag}
                    onClick={(event) => event.stopPropagation()}
                    className="absolute inset-y-0 left-0 w-2 cursor-ew-resize touch-none bg-foreground/0 hover:bg-amber-400/70"
                  />

                  <span className="pointer-events-none truncate font-medium">
                    {label}
                  </span>

                  {/* Right trim handle */}
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Adjust line end"
                    onPointerDown={(event) =>
                      startEdgeDrag(event, line.id, "end")
                    }
                    onPointerMove={moveEdgeDrag}
                    onPointerUp={endEdgeDrag}
                    onPointerCancel={endEdgeDrag}
                    onClick={(event) => event.stopPropagation()}
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize touch-none bg-foreground/0 hover:bg-amber-400/70"
                  />
                </div>
              );
            })}
          </div>

          {/* Playhead */}
          <div
            className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-red-500"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="h-2.5 w-2.5 -translate-x-[4px] rounded-full bg-red-500" />
          </div>
        </div>
      </div>
    </div>
  );
}
