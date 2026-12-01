import { describe, expect, it } from "vitest";
import { groupWords } from "@/lib/captions/group";
import { layoutIssuesForPage } from "@/lib/captions/layoutCheck";
import {
  createEditorState,
  editorReducer,
  getCaptionTrack,
} from "@/lib/editor/reducer";
import { LOOK_LIMITS, maxTextScale, overlapAfterCollision } from "@/lib/timeline/lookScale";
import { applyTemplateOverrides } from "@/lib/timeline/overrides";
import { Timeline, type Word } from "@/lib/timeline/schema";
import { MIXED_RECIPES } from "@/templates/recipes";
import { resolveTemplate } from "@/remotion/resolveTemplate";

function word(id: string, text: string, important = false): Word {
  return {
    id,
    text,
    startMs: 0,
    endMs: 400,
    edited: false,
    important,
  };
}

function timeline() {
  return Timeline.parse({
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs: 2000,
    tracks: [
      {
        id: "captions",
        type: "captions",
        templateId: "clean-white",
        templateVersion: 1,
        templateOverrides: {},
        language: "en",
        direction: "ltr",
        words: [word("w_0", "Hello"), word("w_1", "decision", true)],
        lines: [
          { id: "l1", wordIds: ["w_0", "w_1"], startMs: 0, endMs: 2000 },
        ],
      },
    ],
  });
}

describe("look controls", () => {
  it("clamps every multiplier and delta on load", () => {
    const base = resolveTemplate("clean-white");
    const parsed = applyTemplateOverrides(base, {
      textScale: 9,
      tracking: 40,
      lineHeightScale: 0.1,
    });
    expect(parsed.font.sizePx).toBeCloseTo(base.font.sizePx * 1.6);
    expect(parsed.looks?.special.sizePx).toBeCloseTo((base.looks?.special.sizePx ?? 0) * 1.6);
    expect(parsed.font.letterSpacingPx - resolveTemplate("clean-white").font.letterSpacingPx).toBe(6);
    expect(parsed.font.lineHeight).toBeCloseTo(
      resolveTemplate("clean-white").font.lineHeight * 0.85,
    );
  });

  it("resolves the same looks for preview and export", () => {
    const base = resolveTemplate("hot-script");
    const raw = { textScale: 1.2, tracking: 2, lineHeightScale: 1.1, specialColor: "#112233" };
    const preview = applyTemplateOverrides(base, raw);
    const exported = applyTemplateOverrides(base, raw);
    expect(preview.font).toEqual(exported.font);
    expect(preview.looks).toEqual(exported.looks);
  });

  it("scales overlap and clears it when the special row would cover the line above", () => {
    const base = resolveTemplate("satoshi-fire-script");
    const baseOverlap = base.looks?.special.overlapPrevPx ?? 0;
    const mild = applyTemplateOverrides(base, { textScale: 1.2, lineHeightScale: 1.1 });
    expect(mild.looks?.special.overlapPrevPx).toBeCloseTo(baseOverlap * 1.2 * 1.1);
    expect(overlapAfterCollision(80, 100)).toBe(0);
    expect(overlapAfterCollision(20, 100)).toBe(20);
  });

  it("caps text scale lower for a long word than a short word", () => {
    const template = resolveTemplate("hot-script");
    const line = (id: string) => [{ id: "l", wordIds: [id], startMs: 0, endMs: 1 }];
    const short = maxTextScale(template, line("a"), [word("a", "Go", true)]);
    const long = maxTextScale(template, line("a"), [word("a", "extraordinary", true)]);
    expect(long).toBeLessThan(short);
    expect(short).toBeLessThanOrEqual(LOOK_LIMITS.textScale.max);
  });

  it("keeps page line breaks when scale and tracking change", () => {
    const template = resolveTemplate("clean-white");
    const words = [word("a", "one"), word("b", "two"), word("c", "three")];
    const before = groupWords(words, template.layout);
    const scaled = applyTemplateOverrides(template, {
      textScale: 1.6,
      tracking: 6,
    });
    const after = groupWords(words, scaled.layout);
    expect(after.map((line) => line.wordIds)).toEqual(before.map((line) => line.wordIds));
  });

  it("clears look tweaks on template switch and restores them when switching back", () => {
    let state = createEditorState(timeline());
    state = editorReducer(state, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { textScale: 1.3, yPct: 40, specialColor: "#ABCDEF" },
    });
    state = editorReducer(state, { type: "SET_TEMPLATE", templateId: "hot-script" });
    const away = getCaptionTrack(state.present)?.templateOverrides ?? {};
    expect(away.textScale).toBeUndefined();
    expect(away.specialColor).toBeUndefined();
    expect(away.yPct).toBe(40);
    state = editorReducer(state, { type: "SET_TEMPLATE", templateId: "clean-white" });
    const back = getCaptionTrack(state.present)?.templateOverrides ?? {};
    expect(back.textScale).toBe(1.3);
    expect(back.specialColor).toBe("#ABCDEF");
    expect(back.yPct).toBe(40);
  });

  it("records one undo step for a slider drag", () => {
    let state = createEditorState(timeline());
    state = editorReducer(state, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { textScale: 1.1 },
      recordHistory: true,
    });
    state = editorReducer(state, {
      type: "SET_TEMPLATE_OVERRIDES",
      patch: { textScale: 1.2 },
      recordHistory: false,
    });
    expect(state.past).toHaveLength(1);
    const undone = editorReducer(state, { type: "UNDO" });
    expect(getCaptionTrack(undone.present)?.templateOverrides.textScale).toBeUndefined();
  });

  it("resolves all 23 mixes at slider extremes without invalid sizes or overflow", () => {
    const words = [
      word("a", "the"),
      word("b", "decision", true),
      word("c", "निर्णय"),
    ];
    const extremes = [
      {
        textScale: LOOK_LIMITS.textScale.min,
        tracking: LOOK_LIMITS.tracking.min,
        lineHeightScale: LOOK_LIMITS.lineHeightScale.min,
      },
      {
        textScale: LOOK_LIMITS.textScale.max,
        tracking: LOOK_LIMITS.tracking.max,
        lineHeightScale: LOOK_LIMITS.lineHeightScale.max,
      },
    ];
    expect(MIXED_RECIPES).toHaveLength(23);
    for (const recipe of MIXED_RECIPES) {
      const base = resolveTemplate(recipe.id);
      for (const raw of extremes) {
        const resolved = applyTemplateOverrides(base, raw);
        expect(Number.isFinite(resolved.font.sizePx)).toBe(true);
        expect(resolved.font.sizePx).toBeGreaterThan(0);
        expect(resolved.looks?.special.sizePx).toBeGreaterThan(0);
        expect(Number.isFinite(resolved.looks?.special.sizePx)).toBe(true);
        const issues = layoutIssuesForPage(words, resolved);
        expect(issues.filter((issue) => issue.reason === "overflows the safe area")).toEqual([]);
        expect(issues.filter((issue) => issue.reason === "invalid size")).toEqual([]);
        expect(issues.filter((issue) => issue.reason === "negative size")).toEqual([]);
      }
    }
  });
});
