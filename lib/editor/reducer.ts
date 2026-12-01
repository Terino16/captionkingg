import {
  changeWordText,
  deleteWord,
  insertWordBetween,
  mergeWords,
  splitWord,
} from "../captions/edit";
import {
  applyImportantIds,
  pickImportant,
  refreshAutoImportant,
  type EmphasisAmount,
} from "../emphasis/pick";
import { groupWords, type GroupLayout } from "../captions/group";
import { parseTemplateOverrides, type TemplateOverrides } from "../timeline/overrides";
import type { CaptionTrack, Timeline } from "../timeline/schema";
import {
  isTemplateId,
  resolveTemplate,
  type TemplateId,
} from "../../remotion/resolveTemplate";

export const MAX_HISTORY = 100;
export const MIN_LINE_DURATION_MS = 200;

export type EditorState = {
  past: Timeline[];
  present: Timeline;
  future: Timeline[];
};

export type EditorAction =
  | { type: "SET_TEMPLATE"; templateId: TemplateId }
  | { type: "EDIT_WORD_TEXT"; wordId: string; text: string }
  | { type: "DELETE_WORD"; wordId: string }
  | {
      type: "INSERT_WORD";
      afterWordId: string;
      beforeWordId: string;
      text: string;
    }
  | {
      type: "SPLIT_WORD";
      wordId: string;
      firstText: string;
      secondText: string;
    }
  | { type: "MERGE_WORDS"; firstWordId: string; secondWordId: string }
  | { type: "TOGGLE_IMPORTANT"; wordId: string }
  | { type: "CLEAR_WORD_STYLES" }
  | { type: "SET_EMPHASIS_AMOUNT"; amount: EmphasisAmount }
  | {
      type: "APPLY_EMPHASIS";
      importantIds: readonly string[];
      emphasis: NonNullable<CaptionTrack["emphasis"]>;
    }
  | {
      type: "SET_LINE_TIMING";
      lineId: string;
      startMs?: number;
      endMs?: number;
      recordHistory?: boolean;
    }
  | {
      type: "SET_TEMPLATE_OVERRIDES";
      patch: Partial<TemplateOverrides>;
      recordHistory?: boolean;
    }
  | { type: "RESET_TEMPLATE_OVERRIDES" }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "HYDRATE"; timeline: Timeline };

export function createEditorState(timeline: Timeline): EditorState {
  return {
    past: [],
    present: timeline,
    future: [],
  };
}

export function getCaptionTrack(timeline: Timeline): CaptionTrack | null {
  for (const track of timeline.tracks) {
    if (track.type === "captions") {
      return track;
    }
  }
  return null;
}

export function templateIdForTimeline(timeline: Timeline): TemplateId {
  const track = getCaptionTrack(timeline);
  if (track && isTemplateId(track.templateId)) {
    return track.templateId;
  }
  return "clean-white";
}

const LOOK_TWEAK_KEYS = [
  "textScale",
  "tracking",
  "lineHeightScale",
  "specialColor",
] as const;

function stripFontOverride(
  overrides: CaptionTrack["templateOverrides"],
): CaptionTrack["templateOverrides"] {
  if (!("fontId" in overrides)) {
    return overrides;
  }
  const next = { ...overrides };
  delete next.fontId;
  return next;
}

function lookTweaks(
  overrides: CaptionTrack["templateOverrides"],
): Record<string, unknown> {
  const tweaks: Record<string, unknown> = {};
  for (const key of LOOK_TWEAK_KEYS) {
    if (overrides[key] !== undefined) {
      tweaks[key] = overrides[key];
    }
  }
  return tweaks;
}

function swapLookTweaks(
  overrides: CaptionTrack["templateOverrides"],
  fromTemplateId: string,
  toTemplateId: string,
): CaptionTrack["templateOverrides"] {
  const saved = {
    ...((overrides.looksByTemplate as Record<string, Record<string, unknown>> | undefined) ??
      {}),
  };
  const current = lookTweaks(overrides);
  if (Object.keys(current).length > 0) {
    saved[fromTemplateId] = current;
  } else {
    delete saved[fromTemplateId];
  }
  const restored = saved[toTemplateId] ?? {};
  const next: CaptionTrack["templateOverrides"] = { ...overrides };
  for (const key of LOOK_TWEAK_KEYS) {
    delete next[key];
  }
  Object.assign(next, restored);
  if (Object.keys(saved).length > 0) {
    next.looksByTemplate = saved;
  } else {
    delete next.looksByTemplate;
  }
  return next;
}

function repickEditedTrack(before: CaptionTrack, after: CaptionTrack): CaptionTrack {
  try {
    return refreshAutoImportant(before, after);
  } catch {
    return after;
  }
}

function layoutForTrack(track: CaptionTrack): GroupLayout {
  const id: TemplateId = isTemplateId(track.templateId)
    ? track.templateId
    : "clean-white";
  return resolveTemplate(id).layout;
}

function replaceCaptionTrack(
  timeline: Timeline,
  updater: (track: CaptionTrack) => CaptionTrack | null,
): Timeline | null {
  let changed = false;
  const tracks = timeline.tracks.map((track) => {
    if (track.type !== "captions") {
      return track;
    }
    const next = updater(track);
    if (!next || next === track) {
      return track;
    }
    changed = true;
    return next;
  });
  if (!changed) {
    return null;
  }
  return { ...timeline, tracks };
}

function commit(
  state: EditorState,
  next: Timeline | null,
  recordHistory = true,
): EditorState {
  if (!next || next === state.present) {
    return state;
  }
  if (!recordHistory) {
    return {
      past: state.past,
      present: next,
      future: [],
    };
  }
  const past =
    state.past.length >= MAX_HISTORY
      ? [...state.past.slice(state.past.length - MAX_HISTORY + 1), state.present]
      : [...state.past, state.present];
  return {
    past,
    present: next,
    future: [],
  };
}

export function clampLineTiming(input: {
  track: CaptionTrack;
  durationMs: number;
  lineId: string;
  startMs?: number;
  endMs?: number;
}): { startMs: number; endMs: number } | null {
  const index = input.track.lines.findIndex((line) => line.id === input.lineId);
  if (index < 0) {
    return null;
  }
  const line = input.track.lines[index];
  if (!line) {
    return null;
  }

  const prevLine = input.track.lines[index - 1];
  const nextLine = input.track.lines[index + 1];
  const wordsById = new Map(input.track.words.map((word) => [word.id, word]));
  const firstWord = line.wordIds[0] ? wordsById.get(line.wordIds[0]) : undefined;
  const lastWordId = line.wordIds[line.wordIds.length - 1];
  const lastWord = lastWordId ? wordsById.get(lastWordId) : undefined;

  const minStart = prevLine ? prevLine.endMs : 0;
  const maxEnd = nextLine
    ? nextLine.startMs
    : Math.max(input.durationMs, line.endMs);

  let startMs = line.startMs;
  let endMs = line.endMs;

  if (input.startMs !== undefined && Number.isFinite(input.startMs)) {
    const requestedStart = Math.round(input.startMs);
    const wordStartCap = firstWord ? firstWord.endMs : endMs;
    const minDurationCap = endMs - MIN_LINE_DURATION_MS;
    const maxStart = Math.max(minStart, Math.min(wordStartCap, minDurationCap));
    startMs = Math.max(minStart, Math.min(maxStart, requestedStart));
  }

  if (input.endMs !== undefined && Number.isFinite(input.endMs)) {
    const requestedEnd = Math.round(input.endMs);
    const wordEndFloor = lastWord ? lastWord.startMs : startMs;
    const minDurationFloor = startMs + MIN_LINE_DURATION_MS;
    const minEnd = Math.min(maxEnd, Math.max(wordEndFloor, minDurationFloor));
    endMs = Math.max(minEnd, Math.min(maxEnd, requestedEnd));
  }

  return { startMs, endMs };
}

export function editorReducer(
  state: EditorState,
  action: EditorAction,
): EditorState {
  switch (action.type) {
    case "HYDRATE":
      return createEditorState(action.timeline);

    case "UNDO": {
      if (state.past.length === 0) {
        return state;
      }
      const previous = state.past[state.past.length - 1];
      if (!previous) {
        return state;
      }
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }

    case "REDO": {
      if (state.future.length === 0) {
        return state;
      }
      const next = state.future[0];
      if (!next) {
        return state;
      }
      return {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }

    case "SET_TEMPLATE": {
      const template = resolveTemplate(action.templateId);
      const next = replaceCaptionTrack(state.present, (track) => {
        if (
          track.templateId === template.id &&
          track.templateVersion === template.version
        ) {
          return null;
        }
        const swapped = swapLookTweaks(
          track.templateOverrides,
          track.templateId,
          template.id,
        );
        const templateOverrides =
          template.id === "clean-white" ? swapped : stripFontOverride(swapped);
        return {
          ...track,
          templateId: template.id,
          templateVersion: template.version,
          templateOverrides,
          lines: groupWords(track.words, template.layout),
        };
      });
      return commit(state, next);
    }

    case "EDIT_WORD_TEXT": {
      const trimmed = action.text.trim();
      if (trimmed.length === 0) {
        return state;
      }
      const next = replaceCaptionTrack(state.present, (track) => {
        const existing = track.words.find((word) => word.id === action.wordId);
        if (!existing || existing.text === trimmed) {
          return null;
        }
        const updated = changeWordText(
          track.words,
          track.lines,
          layoutForTrack(track),
          action.wordId,
          trimmed,
        );
        return repickEditedTrack(track, {
          ...track,
          words: updated.words,
          lines: updated.lines,
        });
      });
      return commit(state, next);
    }

    case "DELETE_WORD": {
      const next = replaceCaptionTrack(state.present, (track) => {
        if (!track.words.some((word) => word.id === action.wordId)) {
          return null;
        }
        const updated = deleteWord(
          track.words,
          track.lines,
          layoutForTrack(track),
          action.wordId,
        );
        return repickEditedTrack(track, {
          ...track,
          words: updated.words,
          lines: updated.lines,
        });
      });
      return commit(state, next);
    }

    case "INSERT_WORD": {
      const trimmed = action.text.trim();
      if (trimmed.length === 0) {
        return state;
      }
      const next = replaceCaptionTrack(state.present, (track) => {
        const afterIndex = track.words.findIndex(
          (word) => word.id === action.afterWordId,
        );
        const beforeIndex = track.words.findIndex(
          (word) => word.id === action.beforeWordId,
        );
        if (afterIndex < 0 || beforeIndex !== afterIndex + 1) {
          return null;
        }
        const updated = insertWordBetween(
          track.words,
          track.lines,
          layoutForTrack(track),
          action.afterWordId,
          action.beforeWordId,
          trimmed,
        );
        return repickEditedTrack(track, {
          ...track,
          words: updated.words,
          lines: updated.lines,
        });
      });
      return commit(state, next);
    }

    case "SPLIT_WORD": {
      const firstText = action.firstText.trim();
      const secondText = action.secondText.trim();
      if (firstText.length === 0 || secondText.length === 0) {
        return state;
      }
      const next = replaceCaptionTrack(state.present, (track) => {
        if (!track.words.some((word) => word.id === action.wordId)) {
          return null;
        }
        const updated = splitWord(
          track.words,
          track.lines,
          layoutForTrack(track),
          action.wordId,
          firstText,
          secondText,
        );
        return repickEditedTrack(track, {
          ...track,
          words: updated.words,
          lines: updated.lines,
        });
      });
      return commit(state, next);
    }

    case "MERGE_WORDS": {
      const next = replaceCaptionTrack(state.present, (track) => {
        const firstIndex = track.words.findIndex(
          (word) => word.id === action.firstWordId,
        );
        const secondIndex = track.words.findIndex(
          (word) => word.id === action.secondWordId,
        );
        if (firstIndex < 0 || secondIndex !== firstIndex + 1) {
          return null;
        }
        const updated = mergeWords(
          track.words,
          track.lines,
          layoutForTrack(track),
          action.firstWordId,
          action.secondWordId,
        );
        return repickEditedTrack(track, {
          ...track,
          words: updated.words,
          lines: updated.lines,
        });
      });
      return commit(state, next);
    }

    case "TOGGLE_IMPORTANT": {
      const next = replaceCaptionTrack(state.present, (track) => {
        const existing = track.words.find((word) => word.id === action.wordId);
        if (!existing) {
          return null;
        }
        const important = !existing.important;
        return {
          ...track,
          words: track.words.map((word) => {
            if (word.id !== action.wordId) {
              return word;
            }
            if (!important) {
              const rest = { ...word, important: false };
              delete rest.importantBy;
              return rest;
            }
            return { ...word, important: true, importantBy: "user" as const };
          }),
        };
      });
      return commit(state, next);
    }

    case "CLEAR_WORD_STYLES": {
      const next = replaceCaptionTrack(state.present, (track) => {
        let changed = false;
        const words = track.words.map((word) => {
          if (word.importantBy === "user" || !word.important) {
            return word;
          }
          changed = true;
          const rest = { ...word, important: false };
          delete rest.importantBy;
          return rest;
        });
        if (!changed) {
          return null;
        }
        return { ...track, words };
      });
      return commit(state, next);
    }

    case "SET_EMPHASIS_AMOUNT": {
      const next = replaceCaptionTrack(state.present, (track) => {
        const picked = pickImportant(track, action.amount);
        return {
          ...track,
          words: applyImportantIds(track.words, picked.importantIds, {
            preserveUser: true,
          }),
          emphasis: {
            source: "rules",
            hash: picked.hash,
            at: Date.now(),
            amount: action.amount,
          },
        };
      });
      return commit(state, next);
    }

    case "APPLY_EMPHASIS": {
      const next = replaceCaptionTrack(state.present, (track) => ({
        ...track,
        words: applyImportantIds(track.words, action.importantIds, {
          preserveUser: true,
        }),
        emphasis: action.emphasis,
      }));
      return commit(state, next);
    }

    case "SET_LINE_TIMING": {
      const next = replaceCaptionTrack(state.present, (track) => {
        const clamped = clampLineTiming({
          track,
          durationMs: state.present.durationMs,
          lineId: action.lineId,
          startMs: action.startMs,
          endMs: action.endMs,
        });
        if (!clamped) {
          return null;
        }
        const existing = track.lines.find((line) => line.id === action.lineId);
        if (
          !existing ||
          (existing.startMs === clamped.startMs &&
            existing.endMs === clamped.endMs)
        ) {
          return null;
        }
        return {
          ...track,
          lines: track.lines.map((line) =>
            line.id === action.lineId
              ? { ...line, startMs: clamped.startMs, endMs: clamped.endMs }
              : line,
          ),
        };
      });
      return commit(state, next, action.recordHistory ?? true);
    }

    case "SET_TEMPLATE_OVERRIDES": {
      const next = replaceCaptionTrack(state.present, (track) => {
        const current = parseTemplateOverrides(track.templateOverrides);
        const merged: Record<string, unknown> = { ...current };
        let changed = false;
        for (const [key, value] of Object.entries(action.patch)) {
          if (value === undefined) {
            if (key in merged) {
              delete merged[key];
              changed = true;
            }
          } else if (merged[key] !== value) {
            merged[key] = value;
            changed = true;
          }
        }
        const validated = parseTemplateOverrides(merged);
        if (!changed) {
          return null;
        }
        const stored = {
          ...((validated.looksByTemplate as Record<string, Record<string, unknown>> | undefined) ??
            {}),
        };
        const tweaks = lookTweaks(validated);
        if (Object.keys(tweaks).length > 0) {
          stored[track.templateId] = tweaks;
        } else {
          delete stored[track.templateId];
        }
        const templateOverrides: CaptionTrack["templateOverrides"] = { ...validated };
        if (Object.keys(stored).length > 0) {
          templateOverrides.looksByTemplate = stored;
        } else {
          delete templateOverrides.looksByTemplate;
        }
        return { ...track, templateOverrides };
      });
      return commit(state, next, action.recordHistory ?? true);
    }

    case "RESET_TEMPLATE_OVERRIDES": {
      const next = replaceCaptionTrack(state.present, (track) => {
        if (Object.keys(track.templateOverrides).length === 0) {
          return null;
        }
        return { ...track, templateOverrides: {} };
      });
      return commit(state, next);
    }
  }
}
