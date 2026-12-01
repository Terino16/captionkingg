"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { ClearEmphasisDialog } from "@/components/editor/ClearEmphasisDialog";
import { EMPHASIS_REPICK_CREDITS, formatCredits } from "@/lib/billing/plans";
import { Eraser, Loader2, Merge, Plus, Scissors, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { visibleWindows } from "@/lib/captions/display";
import type { EditorAction } from "@/lib/editor/reducer";
import type { CaptionTrack, Word } from "@/lib/timeline/schema";

const LOW_CONFIDENCE_THRESHOLD = 0.6;

type ToolMode = "edit" | "split" | "insert";

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.max(0, ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${seconds}`;
}

function defaultSplitParts(text: string): [string, string] {
  const spaceIndex = text.indexOf(" ");
  if (spaceIndex > 0 && spaceIndex < text.length - 1) {
    return [text.slice(0, spaceIndex).trim(), text.slice(spaceIndex + 1).trim()];
  }
  const chars = Array.from(text);
  const mid = Math.max(1, Math.floor(chars.length / 2));
  return [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
}

export function TextTab({
  track,
  currentTimeMs,
  selectedLineId,
  focusLineRequest,
  onSelectLine,
  onSeekMs,
  dispatch,
  onAutoEmphasis,
  emphasisLoading,
  emphasisError,
  emphasisNote,
}: {
  track: CaptionTrack;
  currentTimeMs: number;
  selectedLineId: string | null;
  focusLineRequest: { lineId: string; seq: number } | null;
  onSelectLine: (lineId: string) => void;
  onSeekMs: (timeMs: number) => void;
  dispatch: (action: EditorAction) => void;
  onAutoEmphasis: () => void;
  emphasisLoading: boolean;
  emphasisError: string | null;
  emphasisNote: string | null;
}) {
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const { credits } = useEntitlements();
  const shortOnCredits = credits !== null && credits < EMPHASIS_REPICK_CREDITS;
  const [toolMode, setToolMode] = useState<ToolMode>("edit");
  const [draftText, setDraftText] = useState("");
  const [splitFirst, setSplitFirst] = useState("");
  const [splitSecond, setSplitSecond] = useState("");
  const [insertText, setInsertText] = useState("");

  const [lastFocusSeq, setLastFocusSeq] = useState(0);
  const lineRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const editInputRef = useRef<HTMLInputElement>(null);
  const cancelingRef = useRef(false);

  const wordsById = useMemo(
    () => new Map(track.words.map((word) => [word.id, word])),
    [track.words],
  );

  const wordIndexById = useMemo(
    () => new Map(track.words.map((word, index) => [word.id, index])),
    [track.words],
  );

  const windows = useMemo(() => visibleWindows(track.lines), [track.lines]);

  const activeLineId = useMemo(() => {
    const index = windows.findIndex(
      (window) => currentTimeMs >= window.startMs && currentTimeMs < window.endMs,
    );
    return index >= 0 ? (track.lines[index]?.id ?? null) : null;
  }, [currentTimeMs, track.lines, windows]);

  useEffect(() => {
    if (!activeLineId) {
      return;
    }
    const element = lineRefs.current[activeLineId];
    if (element) {
      element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [activeLineId]);

  useEffect(() => {
    if (!selectedLineId) {
      return;
    }
    const element = lineRefs.current[selectedLineId];
    if (element) {
      element.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [selectedLineId]);

  if (focusLineRequest && focusLineRequest.seq !== lastFocusSeq) {
    setLastFocusSeq(focusLineRequest.seq);
    const line = track.lines.find((item) => item.id === focusLineRequest.lineId);
    const firstWordId = line?.wordIds[0];
    const firstWord = firstWordId ? wordsById.get(firstWordId) : undefined;
    if (firstWord) {
      setSelectedWordId(firstWord.id);
      setToolMode("edit");
      setDraftText(firstWord.text);
      const [first, second] = defaultSplitParts(firstWord.text);
      setSplitFirst(first);
      setSplitSecond(second);
      setInsertText("");
    }
  }

  useEffect(() => {
    if (lastFocusSeq === 0) {
      return;
    }
    editInputRef.current?.focus();
    editInputRef.current?.select();
  }, [lastFocusSeq]);

  const selectedWord: Word | null = selectedWordId
    ? (wordsById.get(selectedWordId) ?? null)
    : null;
  const selectedIndex =
    selectedWord !== null ? (wordIndexById.get(selectedWord.id) ?? -1) : -1;
  const nextWord =
    selectedIndex >= 0 ? (track.words[selectedIndex + 1] ?? null) : null;

  const lowConfidenceCount = useMemo(
    () =>
      track.words.filter(
        (word) =>
          word.confidence !== undefined &&
          word.confidence < LOW_CONFIDENCE_THRESHOLD,
      ).length,
    [track.words],
  );

  const hasAutoStyles = useMemo(
    () => track.words.some((word) => word.importantBy === "auto"),
    [track.words],
  );

  function selectWord(word: Word, focusInput = false) {
    setSelectedWordId(word.id);
    setToolMode("edit");
    setDraftText(word.text);
    const [first, second] = defaultSplitParts(word.text);
    setSplitFirst(first);
    setSplitSecond(second);
    setInsertText("");
    if (focusInput) {
      window.requestAnimationFrame(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      });
    }
  }

  function stepSelectedWord(delta: -1 | 1) {
    if (!selectedWord || selectedIndex < 0) {
      return;
    }
    commitWordEdit();
    const target = track.words[selectedIndex + delta];
    if (!target) {
      return;
    }
    const targetLine = track.lines.find((line) =>
      line.wordIds.includes(target.id),
    );
    if (targetLine) {
      onSelectLine(targetLine.id);
    }
    onSeekMs(target.startMs);
    selectWord(target, true);
  }

  function commitWordEdit() {
    if (cancelingRef.current) {
      cancelingRef.current = false;
      return;
    }
    if (!selectedWord) {
      return;
    }
    const trimmed = draftText.trim();
    if (trimmed.length === 0) {
      setDraftText(selectedWord.text);
      return;
    }
    if (trimmed !== selectedWord.text) {
      dispatch({
        type: "EDIT_WORD_TEXT",
        wordId: selectedWord.id,
        text: trimmed,
      });
    }
  }

  function handleSplit() {
    if (!selectedWord) {
      return;
    }
    const first = splitFirst.trim();
    const second = splitSecond.trim();
    if (first.length === 0 || second.length === 0) {
      return;
    }
    dispatch({
      type: "SPLIT_WORD",
      wordId: selectedWord.id,
      firstText: first,
      secondText: second,
    });
    setToolMode("edit");
    setDraftText(first);
  }

  function handleInsert() {
    if (!selectedWord || !nextWord) {
      return;
    }
    const trimmed = insertText.trim();
    if (trimmed.length === 0) {
      return;
    }
    dispatch({
      type: "INSERT_WORD",
      afterWordId: selectedWord.id,
      beforeWordId: nextWord.id,
      text: trimmed,
    });
    setInsertText("");
    setToolMode("edit");
  }

  function handleMerge() {
    if (!selectedWord || !nextWord) {
      return;
    }
    dispatch({
      type: "MERGE_WORDS",
      firstWordId: selectedWord.id,
      secondWordId: nextWord.id,
    });
    setDraftText(`${selectedWord.text} ${nextWord.text}`);
    setToolMode("edit");
  }

  function handleDelete() {
    if (!selectedWord) {
      return;
    }
    dispatch({ type: "DELETE_WORD", wordId: selectedWord.id });
    setSelectedWordId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">Captions</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Click a line to seek. Click a word to edit, split, merge, insert, or delete.
          </p>
        </div>
        {lowConfidenceCount > 0 ? (
          <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
            {lowConfidenceCount} low confidence
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={emphasisLoading || shortOnCredits}
          onClick={onAutoEmphasis}
        >
          {emphasisLoading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Sparkles className="h-3 w-3" />
          )}
          {emphasisLoading
            ? "Finding emphasis"
            : `Auto emphasis · ${formatCredits(EMPHASIS_REPICK_CREDITS)}`}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={emphasisLoading || !hasAutoStyles}
          onClick={() => setConfirmClear(true)}
        >
          <Eraser className="h-3 w-3" />
          Clear emphasis
        </Button>
        <ClearEmphasisDialog
          open={confirmClear}
          onClose={() => setConfirmClear(false)}
          onConfirm={() => dispatch({ type: "CLEAR_WORD_STYLES" })}
        />
        {emphasisNote ? (
          <span className="text-xs text-muted-foreground">{emphasisNote}</span>
        ) : null}
        {emphasisError ? (
          <span className="text-xs text-destructive">{emphasisError}</span>
        ) : null}
      </div>

      {selectedWord ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Selected word ({formatTimestamp(selectedWord.startMs)} -{" "}
              {formatTimestamp(selectedWord.endMs)})
            </span>
            {selectedWord.confidence !== undefined ? (
              <span>
                Confidence {Math.round(selectedWord.confidence * 100)}%
              </span>
            ) : null}
          </div>

          {toolMode === "edit" ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                commitWordEdit();
              }}
            >
              <input
                ref={editInputRef}
                type="text"
                aria-label="Edit word text"
                className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-sm"
                value={draftText}
                onChange={(event) => setDraftText(event.target.value)}
                onBlur={commitWordEdit}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancelingRef.current = true;
                    setDraftText(selectedWord.text);
                    event.currentTarget.blur();
                  } else if (event.key === "Tab") {
                    event.preventDefault();
                    stepSelectedWord(event.shiftKey ? -1 : 1);
                  }
                }}
              />
              <Button type="submit" size="sm">
                Apply
              </Button>
            </form>
          ) : null}

          {toolMode === "split" ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                handleSplit();
              }}
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="First part"
                  placeholder="First word"
                  className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-sm"
                  value={splitFirst}
                  onChange={(event) => setSplitFirst(event.target.value)}
                />
                <input
                  type="text"
                  aria-label="Second part"
                  placeholder="Second word"
                  className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-sm"
                  value={splitSecond}
                  onChange={(event) => setSplitSecond(event.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setToolMode("edit")}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    splitFirst.trim().length === 0 ||
                    splitSecond.trim().length === 0
                  }
                >
                  Split word
                </Button>
              </div>
            </form>
          ) : null}

          {toolMode === "insert" && nextWord ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                handleInsert();
              }}
            >
              <input
                type="text"
                aria-label="New word to insert"
                placeholder={`Insert between "${selectedWord.text}" and "${nextWord.text}"`}
                className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-sm"
                value={insertText}
                onChange={(event) => setInsertText(event.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setToolMode("edit")}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={insertText.trim().length === 0}
              >
                Insert
              </Button>
            </form>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant={toolMode === "split" ? "secondary" : "outline"}
              disabled={Array.from(selectedWord.text).length < 2}
              onClick={() => {
                const [first, second] = defaultSplitParts(selectedWord.text);
                setSplitFirst(first);
                setSplitSecond(second);
                setToolMode(toolMode === "split" ? "edit" : "split");
              }}
            >
              <Scissors className="h-3 w-3" />
              Split
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={!nextWord}
              onClick={handleMerge}
            >
              <Merge className="h-3 w-3" />
              Merge next
            </Button>
            <Button
              type="button"
              size="xs"
              variant={toolMode === "insert" ? "secondary" : "outline"}
              disabled={!nextWord}
              onClick={() => {
                setInsertText("");
                setToolMode(toolMode === "insert" ? "edit" : "insert");
              }}
            >
              <Plus className="h-3 w-3" />
              Insert after
            </Button>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              onClick={handleDelete}
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        {track.lines.length === 0 ? (
          <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
            No caption lines left. Use Undo to restore words.
          </p>
        ) : (
          track.lines.map((line) => {
            const isActive = line.id === activeLineId;
            const isSelectedLine = line.id === selectedLineId;
            const lineWords = line.wordIds.flatMap((id) => {
              const word = wordsById.get(id);
              return word ? [word] : [];
            });

            return (
              <div
                key={line.id}
                ref={(node) => {
                  lineRefs.current[line.id] = node;
                }}
                onClick={() => {
                  onSelectLine(line.id);
                  onSeekMs(line.startMs);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectLine(line.id);
                    onSeekMs(line.startMs);
                  }
                }}
                className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-colors cursor-pointer ${
                  isSelectedLine
                    ? "border-foreground bg-muted/70 ring-1 ring-foreground/20"
                    : isActive
                      ? "border-amber-500/70 bg-amber-500/10"
                      : "border-border hover:border-foreground/40"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <span>
                    {formatTimestamp(line.startMs)} - {formatTimestamp(line.endMs)}
                  </span>
                  {isActive ? (
                    <span className="font-sans font-medium text-foreground">
                      Playing
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lineWords.map((word) => {
                    const isLowConfidence =
                      word.confidence !== undefined &&
                      word.confidence < LOW_CONFIDENCE_THRESHOLD;
                    const isSelected = word.id === selectedWordId;
                    return (
                      <button
                        key={word.id}
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelectLine(line.id);
                          onSeekMs(word.startMs);
                          selectWord(word, true);
                          dispatch({
                            type: "TOGGLE_IMPORTANT",
                            wordId: word.id,
                          });
                        }}
                        aria-pressed={word.important}
                        title={word.important ? "Important" : "Not important"}
                        className={`rounded-md px-2 py-0.5 text-sm transition-colors ${
                          word.important
                            ? "ring-2 ring-foreground"
                            : ""
                        } ${
                          isSelected
                            ? "bg-foreground text-background"
                            : isLowConfidence
                              ? "border border-amber-500/60 bg-amber-500/15 text-amber-950 hover:bg-amber-500/25 dark:text-amber-100"
                              : "bg-muted hover:bg-muted/80"
                        }`}
                      >
                        {word.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
