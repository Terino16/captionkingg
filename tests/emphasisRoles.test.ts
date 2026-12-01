import { describe, expect, it } from "vitest";
import {
  dropShadowForWord,
  isSingleFontTemplate,
  lookToWordStyle,
  prepareLineForRender,
} from "@/lib/templates/resolveRoleLook";
import { applyTemplateOverrides } from "@/lib/timeline/overrides";
import type { Fill } from "@/lib/timeline/template";
import type { Word } from "@/lib/timeline/schema";
import { MIXED_RECIPES } from "@/templates/recipes";
import { resolveTemplate, templateIds } from "@/remotion/resolveTemplate";

function fillInk(fill: Fill | undefined): string | undefined {
  if (!fill) {
    return undefined;
  }
  return fill.type === "solid" ? fill.color : fill.stops[0]?.color;
}

function word(id: string, text: string, important = false): Word {
  return { id, text, startMs: 0, endMs: 400, edited: false, important };
}

describe("special rendering", () => {
  it("caps special words per page, skips adjacent words, and uses altColor for the second", () => {
    const template = resolveTemplate("satoshi-fire-script");
    const withCap = {
      ...template,
      looks: template.looks
        ? { ...template.looks, maxColoredPerPage: 2 }
        : undefined,
    };
    const prepared = prepareLineForRender(
      [
        word("a", "alpha", true),
        word("b", "bravo", true),
        word("c", "charlie", true),
        word("d", "delta", true),
      ],
      withCap,
    );
    expect(prepared.words.map((item) => item.style ?? "normal")).toEqual([
      "special",
      "normal",
      "specialAlt",
      "normal",
    ]);
    expect(prepared.template.wordStyles?.specialAlt?.fill).toEqual({
      type: "solid",
      color: "#FFFFFF",
    });
  });

  it("renders a Hindi important word in the normal font with the special color", () => {
    const template = resolveTemplate("satoshi-fire-script");
    const prepared = prepareLineForRender([word("h", "निर्णय", true)], template);
    const style = prepared.template.wordStyles?.[prepared.words[0]?.style ?? ""];
    expect(style?.fontFamily).not.toBe(template.looks?.specialFont);
    expect(style?.fontFamily).toBe("Noto Sans Devanagari");
    expect(style?.fill).toEqual(template.looks?.special.fill);
  });

  it("keeps the normal fill when the template has a single font", () => {
    for (const id of ["stars", "clean-white"] as const) {
      const template = resolveTemplate(id);
      const prepared = prepareLineForRender([word("a", "developed", true)], template);
      const style = prepared.template.wordStyles?.[prepared.words[0]?.style ?? ""];
      expect(style?.fill).toEqual(template.looks?.normal.fill);
    }

    const stars = resolveTemplate("stars");
    const overridden = applyTemplateOverrides(stars, { specialColor: "#00AA00" });
    expect(overridden.looks?.special.fill).toEqual(stars.looks?.special.fill);
    const painted = prepareLineForRender([word("a", "developed", true)], overridden);
    const paintedStyle = painted.template.wordStyles?.[painted.words[0]?.style ?? ""];
    expect(paintedStyle?.fill).toEqual(stars.looks?.normal.fill);

    const fontTemplate = resolveTemplate("font-fontshare-satoshi");
    const fontPrepared = prepareLineForRender([word("a", "Hello", true)], fontTemplate);
    const fontStyle = fontPrepared.template.wordStyles?.[fontPrepared.words[0]?.style ?? ""];
    expect(fontStyle?.fill).toEqual({ type: "solid", color: "#FFFFFF" });
  });

  it("collapses every single-font template onto one ink, including the white alt color", () => {
    const singles = templateIds.map((id) => resolveTemplate(id)).filter(isSingleFontTemplate);
    expect(singles.map((template) => template.id)).toEqual([
      "clean-white",
      "stars",
      "beth-ellen",
      "chewy",
      "sriracha",
      "caveat",
      "pixelify",
      "pacifico",
      "fredoka",
      "satisfy",
      "varela-round",
      "great-vibes",
      "inter",
      "press-start",
      "cookie",
      "baloo",
      "silkscreen",
      "micro-5",
      "permanent-marker",
    ]);
    for (const template of singles) {
      const ink = fillInk(template.looks?.normal.fill);
      expect(fillInk(template.looks?.special.fill)?.toLowerCase()).toBe(ink?.toLowerCase());
      expect(template.looks?.altColor.toLowerCase()).toBe(ink?.toLowerCase());
      const prepared = prepareLineForRender(
        [word("a", "one", true), word("b", "two", false), word("c", "three", true)],
        { ...template, looks: template.looks ? { ...template.looks, maxColoredPerPage: 2 } : undefined },
      );
      for (const item of prepared.words) {
        const style = item.style ? prepared.template.wordStyles?.[item.style] : undefined;
        const painted = fillInk(style?.fill ?? prepared.template.fill);
        expect(painted?.toLowerCase()).toBe(ink?.toLowerCase());
      }
    }
    expect(MIXED_RECIPES.every((recipe) => !isSingleFontTemplate(resolveTemplate(recipe.id)))).toBe(
      true,
    );
  });

  it("paints a single-font shadow on plain words and emphasized words", () => {
    const chewy = resolveTemplate("chewy");
    const shadow = { yPx: 4, blurPx: 10, color: "#2D22F5" };
    expect(dropShadowForWord(chewy, undefined)).toEqual(shadow);
    const special = lookToWordStyle(chewy.looks!.special, chewy);
    expect(dropShadowForWord(chewy, special)).toEqual(shadow);

    const mix = resolveTemplate("hot-script");
    expect(dropShadowForWord(mix, undefined)).toBeUndefined();
  });

  it("applies specialColor on every mixed template", () => {
    const mixes = MIXED_RECIPES.map((recipe) => recipe.id);
    expect(mixes.length).toBe(23);
    for (const id of mixes) {
      const base = resolveTemplate(id);
      const next = applyTemplateOverrides(base, { specialColor: "#00AA00" });
      const fill = next.looks?.special.fill;
      const colors =
        fill?.type === "solid" ? [fill.color] : (fill?.stops.map((stop) => stop.color) ?? []);
      expect(colors.some((color) => color.toLowerCase() === "#00aa00")).toBe(true);
      const white = applyTemplateOverrides(base, { specialColor: "#FFFFFF" });
      expect(white.looks?.special.stroke?.color.toLowerCase()).toBe("#141414");
    }
  });
});
