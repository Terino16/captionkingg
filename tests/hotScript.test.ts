import { describe, expect, it } from "vitest";
import { buildCaptionTrack } from "@/lib/captions/buildTimeline";
import {
  activeWordId,
  LEAD_MS,
  MAX_HOLD_MS,
  visibleWindows,
} from "@/lib/captions/display";
import {
  createEditorState,
  editorReducer,
  getCaptionTrack,
} from "@/lib/editor/reducer";
import { fontFamilies } from "@/lib/fonts/registry";
import { applyTemplateOverrides } from "@/lib/timeline/overrides";
import { Timeline, Word } from "@/lib/timeline/schema";
import { CaptionTemplate } from "@/lib/timeline/template";
import cleanWhite from "@/lib/templates/seed/clean-white.json";
import hotScript from "@/lib/templates/seed/hot-script.json";
import referenceFixture from "@/fixtures/reference-style.timeline.json";
import { resolveTemplate } from "@/remotion/resolveTemplate";

const registeredFonts = new Set<string>(Object.values(fontFamilies));

describe("hot-script template and schema defaults", () => {
  it("parses hot-script with registered fonts for base and every wordStyle", () => {
    const parsed = resolveTemplate("hot-script");
    expect(parsed.id).toBe("hot-script");
    expect(registeredFonts.has(parsed.font.family)).toBe(true);
    expect(parsed.animation.in).toBe("wordReveal");
    expect(parsed.timing).toEqual({ leadMs: 60, maxHoldMs: 80 });
    expect(parsed.looks?.special.fontFamily).toBe("Mansalva");
    expect(parsed.looks?.normal.fontFamily).toBe("Outfit");
    expect(registeredFonts.has(parsed.looks?.special.fontFamily ?? "")).toBe(true);
  });

  it("resolves clean-white with no mix-only fields", () => {
    const clean = resolveTemplate("clean-white");

    expect(clean).toEqual(CaptionTemplate.parse(cleanWhite));
    expect(clean.wordStyles).toBeUndefined();
    expect(clean.looks?.normal.fontFamily).toBe("Montserrat");
    expect(clean.timing).toBeUndefined();
  });

  it("keeps Word.style optional for existing saved timelines", () => {
    const word = Word.parse({
      id: "w_0",
      text: "Hello",
      startMs: 100,
      endMs: 400,
    });
    expect(word.style).toBeUndefined();
    expect(word.edited).toBe(false);
  });

  it("parses fixtures/reference-style.timeline.json", () => {
    const timeline = Timeline.parse(referenceFixture.timeline);
    expect(referenceFixture.template).toBe("hot-script");
    const captions = getCaptionTrack(timeline);
    expect(captions?.lines).toHaveLength(6);
    expect(captions?.words).toHaveLength(18);
  });
});

describe("important numbers", () => {
  it("marks number, currency, and percent tokens important", () => {
    const template = CaptionTemplate.parse(hotScript);
    const words: Word[] = [
      { id: "w_0", text: "I", startMs: 0, endMs: 100, edited: false },
      { id: "w_1", text: "$30,000", startMs: 120, endMs: 300, edited: false },
      { id: "w_2", text: "50%", startMs: 320, endMs: 500, edited: false },
      { id: "w_3", text: "42", startMs: 520, endMs: 700, edited: false },
      { id: "w_4", text: "Business", startMs: 720, endMs: 900, edited: false },
    ];
    const track = buildCaptionTrack({ words, template, language: "en" });
    expect(track.words.find((word) => word.id === "w_1")?.important).toBe(true);
    expect(track.words.find((word) => word.id === "w_2")?.important).toBe(true);
    expect(track.words.find((word) => word.id === "w_3")?.important).toBe(true);
    expect(track.words.find((word) => word.id === "w_0")?.important).not.toBe(true);
  });
});

describe("display timing defaults and template overrides", () => {
  it("defaults visibleWindows and activeWordId to LEAD_MS=60 and MAX_HOLD_MS=250", () => {
    const lines = [
      { startMs: 1000, endMs: 1500 },
      { startMs: 3000, endMs: 3500 },
    ];
    expect(visibleWindows(lines)).toEqual(
      visibleWindows(lines, { leadMs: LEAD_MS, maxHoldMs: MAX_HOLD_MS }),
    );
    expect(visibleWindows(lines)[0]).toEqual({ startMs: 940, endMs: 1750 });

    // Custom timing from hot-script (maxHoldMs: 80)
    expect(visibleWindows(lines, { leadMs: 60, maxHoldMs: 80 })[0]).toEqual({
      startMs: 940,
      endMs: 1580,
    });

    const words = [{ id: "w_0", startMs: 1000, endMs: 1500 }];
    expect(activeWordId(words, 950, 1500)).toBe("w_0");
    expect(activeWordId(words, 950, 1500, { leadMs: 60 })).toBe("w_0");
  });

  it("applies primaryColor and fontSizePx, scales the special face with the font, and moves yPct", () => {
    const base = resolveTemplate("hot-script");
    const overridden = applyTemplateOverrides(base, {
      fontSizePx: 140,
      yPct: 24,
      primaryColor: "#00AAFF",
      activeWordColor: "#FFEE00",
    });

    expect(overridden.font.sizePx).toBe(140);
    expect(overridden.layout.yPct).toBe(24);
    expect(overridden.fill).toEqual({ type: "solid", color: "#00AAFF" });
    expect(overridden.activeWord).toEqual({ mode: "color", color: "#FFEE00" });

    expect(overridden.looks?.special.fill).toEqual(base.looks?.special.fill);
    expect(overridden.looks?.special.sizePx).toBeCloseTo(
      (base.looks?.special.sizePx ?? 0) * (140 / base.font.sizePx),
    );
  });
});

describe("TOGGLE_IMPORTANT reducer action", () => {
  it("toggles important with one undo step", () => {
    const timeline = Timeline.parse(referenceFixture.timeline);
    let state = createEditorState(timeline);

    state = editorReducer(state, {
      type: "TOGGLE_IMPORTANT",
      wordId: "w_0",
    });
    expect(getCaptionTrack(state.present)?.words[0]?.important).toBe(true);
    expect(getCaptionTrack(state.present)?.words[0]?.importantBy).toBe("user");
    expect(state.past).toHaveLength(1);

    state = editorReducer(state, {
      type: "TOGGLE_IMPORTANT",
      wordId: "w_0",
    });
    expect(getCaptionTrack(state.present)?.words[0]?.important).toBe(false);

    state = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(state.present)?.words[0]?.important).toBe(true);
    state = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(state.present)?.words[0]?.important).not.toBe(true);
  });
});
