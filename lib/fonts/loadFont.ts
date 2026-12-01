import { loadFont as loadRemotionFont } from "@remotion/fonts";
import { getAvailableFonts } from "@remotion/google-fonts";
import { staticFile } from "remotion";
import {
  findFontByFamily,
  findFontById,
  googleCatalogIdForFamily,
  type FontCatalogEntry,
} from "./catalog";
import type { FontLoadSpec } from "./collectSpecs";
import { normalizeFontWeights } from "./collectSpecs";
import {
  googleSubsetsForFamily,
  hostedGoogleRelPath,
  prefersHostedGoogle,
} from "./googleHost";

type GoogleFontModule = {
  loadFont: (
    style?: string,
    options?: {
      weights?: string[];
      subsets?: string[];
      ignoreTooManyRequestsWarning?: boolean;
    },
  ) => { fontFamily: string; waitUntilDone: () => Promise<void> };
};

export type FontLoadOptions = {
  weights?: readonly (number | string)[];
  italic?: boolean;
};

const inflight = new Map<string, Promise<void>>();
const hostedFiles = new Map<string, Promise<boolean>>();
const googleModules = new Map<string, Promise<GoogleFontModule>>();
const missingLocalWarnings = new Set<string>();

let googleAvailableByImport: Map<string, () => Promise<unknown>> | null = null;

function getGoogleLoader(importName: string): (() => Promise<unknown>) | undefined {
  if (!googleAvailableByImport) {
    googleAvailableByImport = new Map(
      getAvailableFonts().map((font) => [font.importName, font.load]),
    );
  }
  return googleAvailableByImport.get(importName);
}

function shared(key: string, start: () => Promise<void>): Promise<void> {
  const existing = inflight.get(key);
  if (existing) {
    return existing;
  }
  const promise = start().catch((error: unknown) => {
    inflight.delete(key);
    throw error;
  });
  inflight.set(key, promise);
  return promise;
}

function warnMissingLocal(family: string) {
  const key = family.trim().toLowerCase();
  if (missingLocalWarnings.has(key)) {
    return;
  }
  missingLocalWarnings.add(key);
  console.warn(
    `Local font file missing for "${family}". Falling back to the Google Fonts loader. Run pnpm fonts:sync --google.`,
  );
}

function googleModule(importName: string): Promise<GoogleFontModule> {
  const existing = googleModules.get(importName);
  if (existing) {
    return existing;
  }
  const loader = getGoogleLoader(importName);
  if (!loader) {
    return Promise.reject(new Error(`Unknown Google font import "${importName}"`));
  }
  const promise = loader()
    .then((mod) => mod as GoogleFontModule)
    .catch((error: unknown) => {
      googleModules.delete(importName);
      throw error;
    });
  googleModules.set(importName, promise);
  return promise;
}

async function loadGoogleFace(
  entry: FontCatalogEntry,
  style: "normal" | "italic",
  weights: readonly string[],
): Promise<void> {
  if (!entry.importName) {
    throw new Error(`Google font "${entry.family}" has no import name`);
  }
  const mod = await googleModule(entry.importName);
  const result = mod.loadFont(style, {
    weights: [...weights],
    subsets: [...googleSubsetsForFamily(entry.family)],
  });
  await result.waitUntilDone();
}

async function readHostedFile(
  family: string,
  mode: "browser" | "remotion",
  style: "normal" | "italic",
  weight: string,
  subset: string,
): Promise<boolean> {
  const rel = hostedGoogleRelPath(family, subset, style, weight);
  try {
    if (mode === "remotion") {
      const url = staticFile(rel);
      const response = await fetch(url);
      if (!response.ok) {
        return false;
      }
      await loadRemotionFont({
        family,
        url,
        weight,
        style,
        format: "woff2",
        display: "swap",
      });
      return true;
    }
    if (typeof FontFace === "undefined" || typeof document === "undefined") {
      return false;
    }
    const face = new FontFace(family, `url("/${rel}") format("woff2")`, {
      weight,
      style,
      display: "swap",
    });
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
    return false;
  }
}

function loadHostedFile(
  family: string,
  mode: "browser" | "remotion",
  style: "normal" | "italic",
  weight: string,
  subset: string,
): Promise<boolean> {
  const key = `${family.trim().toLowerCase()}|${style}|${weight}|${subset}`;
  const existing = hostedFiles.get(key);
  if (existing) {
    return existing;
  }
  const promise = readHostedFile(family, mode, style, weight, subset);
  hostedFiles.set(key, promise);
  return promise;
}

async function loadOneHostedGoogle(
  entry: FontCatalogEntry,
  mode: "browser" | "remotion",
  style: "normal" | "italic",
  weight: string,
): Promise<void> {
  const subsets = googleSubsetsForFamily(entry.family);
  const loaded = await Promise.all(
    subsets.map((subset) => loadHostedFile(entry.family, mode, style, weight, subset)),
  );
  if (loaded.every(Boolean)) {
    return;
  }
  if (typeof FontFace !== "undefined" || mode === "remotion") {
    warnMissingLocal(entry.family);
  }
  await loadGoogleFace(entry, style, [weight]);
}

async function loadFontshareEntry(
  entry: FontCatalogEntry,
  mode: "browser" | "remotion",
): Promise<void> {
  const files = entry.files ?? [];
  if (files.length === 0) {
    return;
  }

  if (mode === "remotion") {
    await Promise.all(
      files.map((file) =>
        loadRemotionFont({
          family: entry.family,
          url: staticFile(`fonts/${entry.id}/${file.fileName}`),
          weight: file.weight,
          format: "woff2",
        }),
      ),
    );
    return;
  }

  if (typeof window === "undefined" || typeof FontFace === "undefined") {
    return;
  }

  await Promise.all(
    files.map(async (file) => {
      const url = `/fonts/${entry.id}/${file.fileName}`;
      const face = new FontFace(entry.family, `url("${url}") format("woff2")`, {
        weight: file.weight,
        style: "normal",
        display: "swap",
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
    }),
  );
}

function googleEntryFor(family: string): FontCatalogEntry | undefined {
  return findFontById(googleCatalogIdForFamily(family));
}

function loadFace(
  family: string,
  mode: "browser" | "remotion",
  style: "normal" | "italic",
  weight: string,
): Promise<void> {
  const catalogEntry = findFontByFamily(family);
  const hostedGoogle = prefersHostedGoogle(family) ? googleEntryFor(family) : undefined;
  if (hostedGoogle) {
    return shared(
      `${mode}|${hostedGoogle.family.toLowerCase()}|${style}|${weight}`,
      () => loadOneHostedGoogle(hostedGoogle, mode, style, weight),
    );
  }
  if (catalogEntry?.source === "fontshare") {
    return shared(
      `${mode}|${catalogEntry.family.toLowerCase()}|fontshare`,
      () => loadFontshareEntry(catalogEntry, mode),
    );
  }
  if (catalogEntry?.source === "google") {
    return shared(
      `${mode}|${catalogEntry.family.toLowerCase()}|${style}|${weight}`,
      () => loadOneHostedGoogle(catalogEntry, mode, style, weight),
    );
  }
  return Promise.resolve();
}

function loadSpec(spec: FontLoadSpec, mode: "browser" | "remotion"): Promise<void> {
  const styles: Array<"normal" | "italic"> = spec.italic
    ? ["normal", "italic"]
    : ["normal"];
  const tasks: Promise<void>[] = [];
  for (const style of styles) {
    for (const weight of spec.weights) {
      tasks.push(loadFace(spec.family, mode, style, weight));
    }
  }
  return Promise.all(tasks).then(() => undefined);
}

function specFrom(family: string, options?: FontLoadOptions): FontLoadSpec {
  return {
    family,
    weights: normalizeFontWeights(options?.weights),
    italic: options?.italic === true,
  };
}

function withNoto(specs: readonly FontLoadSpec[]): FontLoadSpec[] {
  const next = specs.map((spec) => ({
    family: spec.family,
    weights: [...spec.weights],
    italic: spec.italic,
  }));
  const noto = next.find(
    (spec) => spec.family.trim().toLowerCase() === "noto sans devanagari",
  );
  if (!noto) {
    next.push({
      family: "Noto Sans Devanagari",
      weights: ["700"],
      italic: false,
    });
    return next;
  }
  if (!noto.weights.includes("700")) {
    noto.weights = [...noto.weights, "700"].sort(
      (left, right) => Number(left) - Number(right),
    );
  }
  return next;
}

/**
 * Loads one catalog font. Weights default to 400 and 700. Italic is loaded
 * only when requested. The same family, weight, style, and mode share one
 * in-flight promise, so a React StrictMode remount does not fetch twice.
 */
export function loadFontById(
  fontId: string,
  mode: "browser" | "remotion" = "browser",
  options?: FontLoadOptions,
): Promise<void> {
  const entry = findFontById(fontId);
  if (!entry) {
    return Promise.resolve();
  }
  return loadSpec(specFrom(entry.family, options), mode);
}

export function loadFontByFamily(
  family: string,
  mode: "browser" | "remotion" = "browser",
  options?: FontLoadOptions,
): Promise<void> {
  return loadSpec(specFrom(family, options), mode);
}

export async function loadFontsForFamilies(
  families: readonly (string | FontLoadSpec)[],
  mode: "browser" | "remotion" = "browser",
): Promise<void> {
  const specs = families.map((item) =>
    typeof item === "string" ? specFrom(item) : specFrom(item.family, item),
  );
  await Promise.all(withNoto(specs).map((spec) => loadSpec(spec, mode)));
}

export function resetFontLoadStateForTests(): void {
  inflight.clear();
  hostedFiles.clear();
  googleModules.clear();
  missingLocalWarnings.clear();
  googleAvailableByImport = null;
}
