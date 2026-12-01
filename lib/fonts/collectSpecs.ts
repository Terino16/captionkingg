import { prepareLineForRender } from "../templates/resolveRoleLook";
import { applyTemplateOverrides } from "../timeline/overrides";
import type { Timeline } from "../timeline/schema";
import type { CaptionTemplate, RoleLook, WordStyle } from "../timeline/template";
import { DEFAULT_FONT_WEIGHTS } from "./googleHost";

export type FontLoadSpec = {
  family: string;
  weights: string[];
  italic: boolean;
};

type WeightBucket = {
  weights: Set<string>;
  italic: boolean;
};

export function normalizeFontWeights(
  weights: readonly (number | string)[] | undefined,
): string[] {
  if (!weights || weights.length === 0) {
    return [...DEFAULT_FONT_WEIGHTS];
  }
  const unique = new Set<string>();
  for (const weight of weights) {
    const value = String(weight).trim();
    if (!/^\d{1,4}$/.test(value)) {
      continue;
    }
    unique.add(String(Number(value)));
  }
  if (unique.size === 0) {
    return [...DEFAULT_FONT_WEIGHTS];
  }
  return Array.from(unique).sort((left, right) => Number(left) - Number(right));
}

function bucket(): Map<string, WeightBucket> {
  return new Map();
}

function addUse(
  uses: Map<string, WeightBucket>,
  family: string | undefined,
  weight: number | undefined,
  italic: boolean,
) {
  const name = family?.trim();
  if (!name) {
    return;
  }
  const current = uses.get(name) ?? { weights: new Set<string>(), italic: false };
  if (typeof weight === "number" && Number.isFinite(weight)) {
    current.weights.add(String(weight));
  }
  if (italic) {
    current.italic = true;
  }
  uses.set(name, current);
}

function addWordStyle(
  uses: Map<string, WeightBucket>,
  style: WordStyle,
  fallbackFamily: string,
  fallbackWeight: number,
) {
  addUse(
    uses,
    style.fontFamily ?? fallbackFamily,
    style.fontWeight ?? fallbackWeight,
    style.fontStyle === "italic",
  );
}

function addRole(
  uses: Map<string, WeightBucket>,
  look: RoleLook | undefined,
  fallbackFamily: string,
  fallbackWeight: number,
) {
  if (!look) {
    return;
  }
  addUse(
    uses,
    look.fontFamily ?? fallbackFamily,
    look.fontWeight ?? fallbackWeight,
    look.italic === true,
  );
}

function collectTemplateUses(
  uses: Map<string, WeightBucket>,
  template: CaptionTemplate,
) {
  addUse(uses, template.font.family, template.font.weight, false);
  for (const style of Object.values(template.wordStyles ?? {})) {
    addWordStyle(uses, style, template.font.family, template.font.weight);
  }
  addRole(uses, template.looks?.normal, template.font.family, template.font.weight);
  addRole(uses, template.looks?.special, template.font.family, template.font.weight);
}

function finalize(uses: Map<string, WeightBucket>): FontLoadSpec[] {
  return Array.from(uses.entries())
    .map(([family, value]) => ({
      family,
      weights:
        value.weights.size > 0
          ? Array.from(value.weights).sort((left, right) => Number(left) - Number(right))
          : [...DEFAULT_FONT_WEIGHTS],
      italic: value.italic,
    }))
    .sort((left, right) => left.family.localeCompare(right.family));
}

export function fontSpecsFromTemplate(template: CaptionTemplate): FontLoadSpec[] {
  const uses = bucket();
  collectTemplateUses(uses, template);
  return finalize(uses);
}

export function collectTimelineFontSpecs(
  base: CaptionTemplate,
  tracks: Timeline["tracks"],
): FontLoadSpec[] {
  const uses = bucket();
  collectTemplateUses(uses, base);
  for (const track of tracks) {
    if (track.type !== "captions") {
      continue;
    }
    const effective = applyTemplateOverrides(base, track.templateOverrides);
    collectTemplateUses(uses, effective);
    for (const line of track.lines) {
      const lineWords = line.wordIds.flatMap((id) => {
        const word = track.words.find((item) => item.id === id);
        return word ? [word] : [];
      });
      if (lineWords.length === 0) {
        continue;
      }
      const prepared = prepareLineForRender(lineWords, effective);
      addUse(uses, prepared.template.font.family, prepared.template.font.weight, false);
      for (const style of Object.values(prepared.template.wordStyles ?? {})) {
        addWordStyle(
          uses,
          style,
          prepared.template.font.family,
          prepared.template.font.weight,
        );
      }
    }
  }
  return finalize(uses);
}

export function fontSpecsKey(specs: readonly FontLoadSpec[]): string {
  return specs
    .map((spec) => `${spec.family}:${spec.weights.join(",")}:${spec.italic ? "italic" : "normal"}`)
    .join("|");
}
