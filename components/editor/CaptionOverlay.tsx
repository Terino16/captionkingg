"use client";

import { useRef, useState } from "react";
import { GripHorizontal } from "lucide-react";

const MIN_Y_PCT = 5;
const MAX_Y_PCT = 95;
const SNAP_THRESHOLD = 2;

function computeSnappedYPct(
  rawPct: number,
  defaultYPct: number,
): { value: number; snappedTo: "center" | "default" | null } {
  const clamped = Math.max(MIN_Y_PCT, Math.min(MAX_Y_PCT, rawPct));
  if (Math.abs(clamped - 50) <= SNAP_THRESHOLD) {
    return { value: 50, snappedTo: "center" };
  }
  if (Math.abs(clamped - defaultYPct) <= SNAP_THRESHOLD) {
    return { value: defaultYPct, snappedTo: "default" };
  }
  return { value: Math.round(clamped), snappedTo: null };
}

export function CaptionOverlay({
  anchor,
  yPct,
  defaultYPct,
  onChangeYPct,
}: {
  anchor: "top" | "center" | "bottom";
  yPct: number;
  defaultYPct: number;
  onChangeYPct: (nextYPct: number, recordHistory: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const hasRecordedRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [snapLabel, setSnapLabel] = useState<"center" | "default" | null>(null);

  function positionFromClientY(clientY: number) {
    const container = containerRef.current;
    if (!container) {
      return null;
    }
    const rect = container.getBoundingClientRect();
    if (rect.height <= 0) {
      return null;
    }
    const rawPct =
      anchor === "bottom"
        ? ((rect.bottom - clientY) / rect.height) * 100
        : ((clientY - rect.top) / rect.height) * 100;
    return computeSnappedYPct(rawPct, defaultYPct);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    hasRecordedRef.current = false;
    setDragging(true);
    setSnapLabel(null);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingRef.current) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next = positionFromClientY(event.clientY);
    if (!next) {
      return;
    }
    setSnapLabel(next.snappedTo);
    const recordHistory = !hasRecordedRef.current;
    hasRecordedRef.current = true;
    onChangeYPct(next.value, recordHistory);
  }

  function finishDrag(event: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingRef.current) {
      return;
    }
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggingRef.current = false;
    setDragging(false);
    setSnapLabel(null);
  }

  const linePositionStyle =
    anchor === "bottom"
      ? { bottom: `${yPct}%` }
      : { top: `${yPct}%` };

  const defaultLineStyle =
    anchor === "bottom"
      ? { bottom: `${defaultYPct}%` }
      : { top: `${defaultYPct}%` };

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-10 select-none"
    >
      {dragging ? (
        <>
          <div
            className="absolute inset-x-0 border-t border-dashed border-white/35"
            style={{ top: "50%" }}
          />
          <div
            className="absolute inset-x-0 border-t border-dotted border-white/35"
            style={defaultLineStyle}
          />
          <div
            className="absolute inset-x-0 border-t border-amber-300/90"
            style={linePositionStyle}
          />
        </>
      ) : null}

      <div
        className="absolute inset-x-0 flex justify-end pr-2"
        style={{
          ...linePositionStyle,
          transform: anchor === "bottom" ? "translateY(50%)" : "translateY(-50%)",
        }}
      >
        <button
          type="button"
          aria-label="Drag caption vertically"
          title="Drag vertically to move captions"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClick={(event) => event.stopPropagation()}
          className={`pointer-events-auto flex touch-none items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium shadow-sm transition-colors cursor-ns-resize ${
            dragging
              ? "border-amber-300 bg-black/85 text-amber-200"
              : "border-white/30 bg-black/60 text-white/90 hover:bg-black/80"
          }`}
        >
          <GripHorizontal className="h-3.5 w-3.5" />
          <span>
            {yPct}%
            {dragging && snapLabel ? ` (${snapLabel})` : ""}
          </span>
        </button>
      </div>
    </div>
  );
}
