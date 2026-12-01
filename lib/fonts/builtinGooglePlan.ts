import { findFontById, googleCatalogIdForFamily } from "./catalog";
import { fontSpecsFromTemplate, type FontLoadSpec } from "./collectSpecs";
import {
  googleSubsetsForFamily,
  hostedGoogleFileName,
  prefersHostedGoogle,
} from "./googleHost";
import { seedTemplateIds } from "../templates/generatedRegistry";
import { resolveTemplate } from "../../remotion/resolveTemplate";

export type HostedGoogleFile = {
  id: string;
  family: string;
  fileName: string;
  licenseFile: "OFL.txt";
  weight: string;
  style: "normal" | "italic";
  subset: string;
};

function mergeSpec(into: Map<string, FontLoadSpec>, spec: FontLoadSpec) {
  const key = spec.family.trim().toLowerCase();
  const current = into.get(key);
  if (!current) {
    into.set(key, {
      family: spec.family,
      weights: [...spec.weights],
      italic: spec.italic,
    });
    return;
  }
  const weights = new Set([...current.weights, ...spec.weights]);
  current.weights = Array.from(weights).sort((left, right) => Number(left) - Number(right));
  current.italic = current.italic || spec.italic;
}

/**
 * Google faces used by the seeded templates, plus Noto Sans Devanagari at
 * 700 for the Hindi fallback. Fontshare-only families are omitted.
 */
export function builtinGoogleFontFiles(): HostedGoogleFile[] {
  const specs = new Map<string, FontLoadSpec>();
  for (const id of seedTemplateIds) {
    for (const spec of fontSpecsFromTemplate(resolveTemplate(id))) {
      mergeSpec(specs, spec);
    }
  }
  mergeSpec(specs, {
    family: "Noto Sans Devanagari",
    weights: ["700"],
    italic: false,
  });

  const files: HostedGoogleFile[] = [];
  const seen = new Set<string>();
  for (const spec of specs.values()) {
    if (!prefersHostedGoogle(spec.family)) {
      continue;
    }
    const entry = findFontById(googleCatalogIdForFamily(spec.family));
    if (!entry) {
      continue;
    }
    const styles: Array<"normal" | "italic"> = spec.italic
      ? ["normal", "italic"]
      : ["normal"];
    for (const style of styles) {
      for (const weight of spec.weights) {
        for (const subset of googleSubsetsForFamily(spec.family)) {
          const fileName = hostedGoogleFileName(spec.family, subset, style, weight);
          const dedupe = `${entry.id}/${fileName}`;
          if (seen.has(dedupe)) {
            continue;
          }
          seen.add(dedupe);
          files.push({
            id: entry.id,
            family: spec.family,
            fileName,
            licenseFile: "OFL.txt",
            weight,
            style,
            subset,
          });
        }
      }
    }
  }
  return files.sort((left, right) =>
    `${left.id}/${left.fileName}`.localeCompare(`${right.id}/${right.fileName}`),
  );
}
