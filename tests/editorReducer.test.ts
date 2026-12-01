import { describe, expect, it } from "vitest";
import {
  createEditorState,
  editorReducer,
  getCaptionTrack,
  MAX_HISTORY,
} from "@/lib/editor/reducer";
import { applyTemplateOverrides } from "@/lib/timeline/overrides";
import { Timeline } from "@/lib/timeline/schema";
import { resolveTemplate } from "@/remotion/resolveTemplate";

function sampleTimeline(): Timeline {
  return Timeline.parse({
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs: 4000,
    tracks: [
      {
        id: "video",
        type: "video",
        clips: [
          {
            id: "clip",
            type: "video",
            src: "https://example.com/video.mp4",
            srcKey: "u/user_1/proj_1/orig.mp4",
            startMs: 0,
            inMs: 0,
            outMs: 4000,
            volume: 1,
            effects: [],
          },
        ],
      },
      {
        id: "captions",
        type: "captions",
        templateId: "clean-white",
        templateVersion: 1,
        templateOverrides: {},
        language: "en",
        direction: "ltr",
        words: [
          { id: "w_0", text: "Hello", startMs: 100, endMs: 400, confidence: 0.95, edited: false },
          { id: "w_1", text: "world", startMs: 500, endMs: 900, confidence: 0.45, edited: false },
          { id: "w_2", text: "today", startMs: 1000, endMs: 1400, confidence: 0.9, edited: false },
        ],
        lines: [
          {
            id: "l_0",
            wordIds: ["w_0", "w_1", "w_2"],
            startMs: 100,
            endMs: 1400,
          },
        ],
      },
    ],
  });
}

describe("editorReducer", () => {
  it("SET_TEMPLATE updates templateId, version, and regroups lines", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "SET_TEMPLATE",
      templateId: "hot-script",
    });
    const track = getCaptionTrack(next.present);
    expect(track?.templateId).toBe("hot-script");
    expect(track?.templateVersion).toBe(1);
    expect(next.past).toHaveLength(1);
    expect(next.future).toHaveLength(0);

    // No-op if same template
    const same = editorReducer(next, {
      type: "SET_TEMPLATE",
      templateId: "hot-script",
    });
    expect(same).toBe(next);
  });

  it("drops a font override when leaving clean-white and keeps other overrides", () => {
    const initial = createEditorState(sampleTimeline());
    const withFont = editorReducer(initial, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { fontId: "fontshare-satoshi", fontSizePx: 80 },
    });
    const next = editorReducer(withFont, {
      type: "SET_TEMPLATE",
      templateId: "hot-script",
    });
    expect(getCaptionTrack(next.present)?.templateOverrides).toEqual({
      fontSizePx: 80,
    });
  });

  it("EDIT_WORD_TEXT updates text, sets edited=true, and preserves timing", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "EDIT_WORD_TEXT",
      wordId: "w_1",
      text: "friends",
    });
    const track = getCaptionTrack(next.present);
    const word = track?.words.find((w) => w.id === "w_1");
    expect(word?.text).toBe("friends");
    expect(word?.edited).toBe(true);
    expect(word?.startMs).toBe(500);
    expect(word?.endMs).toBe(900);
    expect(next.past).toHaveLength(1);

    // Ignores empty or identical text
    expect(
      editorReducer(next, { type: "EDIT_WORD_TEXT", wordId: "w_1", text: "   " }),
    ).toBe(next);
    expect(
      editorReducer(next, { type: "EDIT_WORD_TEXT", wordId: "w_1", text: "friends" }),
    ).toBe(next);
  });

  it("DELETE_WORD removes a word and preserves neighbors", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "DELETE_WORD",
      wordId: "w_1",
    });
    const track = getCaptionTrack(next.present);
    expect(track?.words.map((w) => w.id)).toEqual(["w_0", "w_2"]);
    expect(track?.words[0]?.startMs).toBe(100);
    expect(track?.words[1]?.startMs).toBe(1000);
    expect(next.past).toHaveLength(1);
  });

  it("INSERT_WORD inserts between two adjacent words using the gap", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "INSERT_WORD",
      afterWordId: "w_0",
      beforeWordId: "w_1",
      text: "dear",
    });
    const track = getCaptionTrack(next.present);
    expect(track?.words.map((w) => w.text)).toEqual([
      "Hello",
      "dear",
      "world",
      "today",
    ]);
    const inserted = track?.words[1];
    expect(inserted?.startMs).toBe(400);
    expect(inserted?.endMs).toBe(500);
    expect(inserted?.edited).toBe(true);
    expect(next.past).toHaveLength(1);
  });

  it("SPLIT_WORD splits a word proportionally by character count", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "SPLIT_WORD",
      wordId: "w_1",
      firstText: "wor",
      secondText: "ld",
    });
    const track = getCaptionTrack(next.present);
    expect(track?.words.map((w) => w.text)).toEqual([
      "Hello",
      "wor",
      "ld",
      "today",
    ]);
    expect(track?.words[1]?.startMs).toBe(500);
    expect(track?.words[1]?.endMs).toBe(740);
    expect(track?.words[2]?.startMs).toBe(740);
    expect(track?.words[2]?.endMs).toBe(900);
    expect(next.past).toHaveLength(1);
  });

  it("MERGE_WORDS merges two adjacent words keeping outer timestamps", () => {
    const initial = createEditorState(sampleTimeline());
    const next = editorReducer(initial, {
      type: "MERGE_WORDS",
      firstWordId: "w_0",
      secondWordId: "w_1",
    });
    const track = getCaptionTrack(next.present);
    expect(track?.words.map((w) => w.text)).toEqual(["Hello world", "today"]);
    expect(track?.words[0]?.startMs).toBe(100);
    expect(track?.words[0]?.endMs).toBe(900);
    expect(track?.words[0]?.edited).toBe(true);
    expect(next.past).toHaveLength(1);
  });

  it("SET_TEMPLATE_OVERRIDES and RESET_TEMPLATE_OVERRIDES update templateOverrides", () => {
    const initial = createEditorState(sampleTimeline());
    const styled = editorReducer(initial, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: {
        fontSizePx: 82,
        yPct: 35,
        primaryColor: "#FF5500",
        activeWordColor: "#00FFCC",
      },
    });
    const styledTrack = getCaptionTrack(styled.present);
    expect(styledTrack?.templateOverrides).toEqual({
      fontSizePx: 82,
      yPct: 35,
      primaryColor: "#FF5500",
      activeWordColor: "#00FFCC",
    });

    const reset = editorReducer(styled, { type: "RESET_TEMPLATE_OVERRIDES" });
    expect(getCaptionTrack(reset.present)?.templateOverrides).toEqual({});
    expect(editorReducer(reset, { type: "RESET_TEMPLATE_OVERRIDES" })).toBe(reset);
  });

  it("UNDO and REDO restore previous and future timelines and clear redo on new edits", () => {
    let state = createEditorState(sampleTimeline());
    state = editorReducer(state, {
      type: "EDIT_WORD_TEXT",
      wordId: "w_0",
      text: "Hey",
    });
    state = editorReducer(state, {
      type: "SET_TEMPLATE",
      templateId: "hot-script",
    });

    expect(getCaptionTrack(state.present)?.templateId).toBe("hot-script");
    expect(getCaptionTrack(state.present)?.words[0]?.text).toBe("Hey");

    // Undo template change
    state = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(state.present)?.templateId).toBe("clean-white");
    expect(getCaptionTrack(state.present)?.words[0]?.text).toBe("Hey");
    expect(state.future).toHaveLength(1);

    // Undo text edit
    state = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(state.present)?.words[0]?.text).toBe("Hello");
    expect(state.past).toHaveLength(0);
    expect(state.future).toHaveLength(2);

    // Extra undo is no-op
    expect(editorReducer(state, { type: "UNDO" })).toBe(state);

    // Redo text edit
    state = editorReducer(state, { type: "REDO" });
    expect(getCaptionTrack(state.present)?.words[0]?.text).toBe("Hey");
    expect(state.future).toHaveLength(1);

    // New edit clears redo stack
    state = editorReducer(state, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { yPct: 40 },
    });
    expect(state.future).toHaveLength(0);
    expect(editorReducer(state, { type: "REDO" })).toBe(state);
  });

  it("HYDRATE replaces present and clears history", () => {
    let state = createEditorState(sampleTimeline());
    state = editorReducer(state, {
      type: "EDIT_WORD_TEXT",
      wordId: "w_0",
      text: "Changed",
    });
    const fresh = sampleTimeline();
    const hydrated = editorReducer(state, { type: "HYDRATE", timeline: fresh });
    expect(hydrated.present).toBe(fresh);
    expect(hydrated.past).toHaveLength(0);
    expect(hydrated.future).toHaveLength(0);
  });

  it("caps undo history at MAX_HISTORY", () => {
    let state = createEditorState(sampleTimeline());
    for (let i = 0; i < MAX_HISTORY + 15; i += 1) {
      state = editorReducer(state, {
        type: "EDIT_WORD_TEXT",
        wordId: "w_0",
        text: `Word${i}`,
      });
    }
    expect(state.past).toHaveLength(MAX_HISTORY);
  });

  it("SET_LINE_TIMING clamps to neighbors, word bounds, and 200 ms minimum while keeping word timings", () => {
    const multiLine = Timeline.parse({
      ...sampleTimeline(),
      durationMs: 5000,
      tracks: [
        sampleTimeline().tracks[0],
        {
          id: "captions",
          type: "captions",
          templateId: "clean-white",
          templateVersion: 1,
          templateOverrides: {},
          language: "en",
          direction: "ltr",
          words: [
            { id: "w_0", text: "First", startMs: 100, endMs: 800, edited: false },
            { id: "w_1", text: "Second", startMs: 1200, endMs: 1500, edited: false },
            { id: "w_2", text: "line", startMs: 1600, endMs: 2000, edited: false },
            { id: "w_3", text: "Third", startMs: 2600, endMs: 3200, edited: false },
          ],
          lines: [
            { id: "l_0", wordIds: ["w_0"], startMs: 100, endMs: 800 },
            { id: "l_1", wordIds: ["w_1", "w_2"], startMs: 1200, endMs: 2000 },
            { id: "l_2", wordIds: ["w_3"], startMs: 2600, endMs: 3200 },
          ],
        },
      ],
    });

    let state = createEditorState(multiLine);

    // Expanding into neighbor gap works, clamped at prevLine.endMs (800)
    state = editorReducer(state, {
      type: "SET_LINE_TIMING",
      lineId: "l_1",
      startMs: 500,
    });
    let track = getCaptionTrack(state.present);
    expect(track?.lines[1]?.startMs).toBe(800);
    expect(track?.lines[1]?.endMs).toBe(2000);
    // Words keep their original timings
    expect(track?.words[1]?.startMs).toBe(1200);

    // Expanding end into gap clamps at nextLine.startMs (2600)
    state = editorReducer(state, {
      type: "SET_LINE_TIMING",
      lineId: "l_1",
      endMs: 2900,
    });
    track = getCaptionTrack(state.present);
    expect(track?.lines[1]?.endMs).toBe(2600);

    // Shrinking start past first word's endMs clamps to firstWord.endMs (1500)
    state = editorReducer(state, {
      type: "SET_LINE_TIMING",
      lineId: "l_1",
      startMs: 1900,
    });
    track = getCaptionTrack(state.present);
    expect(track?.lines[1]?.startMs).toBe(1500);

    // Shrinking end past last word's startMs clamps to lastWord.startMs (1600)
    // and enforces minimum 200 ms length (1500 + 200 = 1700)
    state = editorReducer(state, {
      type: "SET_LINE_TIMING",
      lineId: "l_1",
      endMs: 1550,
    });
    track = getCaptionTrack(state.present);
    expect(track?.lines[1]?.endMs).toBe(1700);
    expect((track?.lines[1]?.endMs ?? 0) - (track?.lines[1]?.startMs ?? 0)).toBe(200);

    // Undo and redo restore previous line boundaries
    state = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(state.present)?.lines[1]?.endMs).toBe(2600);
    state = editorReducer(state, { type: "REDO" });
    expect(getCaptionTrack(state.present)?.lines[1]?.endMs).toBe(1700);
  });
});

describe("applyTemplateOverrides", () => {
  it("merges font size, yPct, primary color, and active word color onto a template", () => {
    const base = resolveTemplate("clean-white");
    const overridden = applyTemplateOverrides(base, {
      fontSizePx: 90,
      yPct: 42,
      primaryColor: "#112233",
      activeWordColor: "#445566",
    });
    expect(overridden.font.sizePx).toBe(90);
    expect(overridden.layout.yPct).toBe(42);
    expect(overridden.fill).toEqual({ type: "solid", color: "#112233" });
    expect(overridden.activeWord).toEqual({ mode: "color", color: "#445566" });
    // Base template is never mutated
    expect(base.font.sizePx).toBe(68);
  });

  it("preserves scale animation mode when overriding activeWordColor", () => {
    const base = {
      ...resolveTemplate("clean-white"),
      activeWord: { mode: "scale" as const, scale: 1.16 },
    };
    expect(base.activeWord.mode).toBe("scale");
    expect(base.activeWord.scale).toBe(1.16);

    const overridden = applyTemplateOverrides(base, {
      activeWordColor: "#00FFAA",
    });
    expect(overridden.activeWord.mode).toBe("scale");
    expect(overridden.activeWord.scale).toBe(1.16);
    expect(overridden.activeWord.color).toBe("#00FFAA");
  });
});
