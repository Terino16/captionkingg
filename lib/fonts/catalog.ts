import { getAvailableFonts } from "@remotion/google-fonts";
import { z } from "zod";
import rawFontshareManifest from "../../fonts/fontshare.manifest.json";

export const FontWeightRange = z.object({
  min: z.number().int().min(1).max(1000),
  max: z.number().int().min(1).max(1000),
});

export const FontWeights = z.union([
  z.array(z.number().int().min(1).max(1000)).min(1),
  FontWeightRange,
]);

export const FontshareFile = z.object({
  fileName: z.string().min(1),
  weight: z.string().min(1),
  sourceUrl: z.string().url(),
});

export const FontshareManifestEntry = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  family: z.string().min(1),
  license: z.string().min(1),
  licenseFile: z.string().min(1),
  scripts: z.array(z.string().min(1)).min(1),
  weights: FontWeights,
  isVariable: z.boolean(),
  tags: z.array(z.string()),
  files: z.array(FontshareFile).min(1),
});

export const FontshareManifest = z.object({
  version: z.literal(1),
  source: z.string().url(),
  fonts: z.array(FontshareManifestEntry),
});

export const FontCatalogEntry = z.object({
  id: z.string().min(1),
  family: z.string().min(1),
  source: z.enum(["google", "fontshare"]),
  license: z.string().min(1),
  scripts: z.array(z.string().min(1)).min(1),
  weights: FontWeights,
  isVariable: z.boolean(),
  tags: z.array(z.string()),
  fallback: z.string().min(1),
  importName: z.string().optional(),
  slug: z.string().optional(),
  licenseFile: z.string().optional(),
  files: z.array(FontshareFile).optional(),
});

export type FontWeightRange = z.infer<typeof FontWeightRange>;
export type FontWeights = z.infer<typeof FontWeights>;
export type FontshareFile = z.infer<typeof FontshareFile>;
export type FontshareManifestEntry = z.infer<typeof FontshareManifestEntry>;
export type FontshareManifest = z.infer<typeof FontshareManifest>;
export type FontCatalogEntry = z.infer<typeof FontCatalogEntry>;

export const DEFAULT_FONT_FALLBACK = '"Noto Sans Devanagari", sans-serif';

export const fontshareManifest: FontshareManifest = FontshareManifest.parse(
  rawFontshareManifest,
);

export function slugifyFontFamily(family: string): string {
  return family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function googleCatalogIdForFamily(family: string): string {
  return `google-${slugifyFontFamily(family)}`;
}

function inferGoogleTags(family: string): string[] {
  const lower = family.toLowerCase();
  const tags: string[] = [];
  if (lower.includes("mono") || lower.includes("code")) tags.push("mono");
  else if (
    lower.includes("script") ||
    lower.includes("brush") ||
    lower.includes("hand") ||
    lower.includes("caveat") ||
    lower.includes("mansalva") ||
    lower.includes("pacifico")
  ) {
    tags.push("script");
  } else if (lower.includes("serif") || lower.includes("playfair") || lower.includes("merriweather")) {
    tags.push("serif");
  } else if (lower.includes("display") || lower.includes("anton") || lower.includes("bebas") || lower.includes("bangers")) {
    tags.push("display");
  } else {
    tags.push("sans");
  }
  if (lower.includes("devanagari")) tags.push("devanagari");
  return tags;
}

let cachedCatalog: readonly FontCatalogEntry[] | null = null;
let cachedById: Map<string, FontCatalogEntry> | null = null;
let cachedByFamily: Map<string, FontCatalogEntry> | null = null;

function buildCatalog(): readonly FontCatalogEntry[] {
  const fontshareEntries: FontCatalogEntry[] = fontshareManifest.fonts.map(
    (item) => ({
      id: item.id,
      family: item.family,
      source: "fontshare" as const,
      license: item.license,
      scripts: item.scripts,
      weights: item.weights,
      isVariable: item.isVariable,
      tags: item.tags,
      fallback: DEFAULT_FONT_FALLBACK,
      slug: item.slug,
      licenseFile: item.licenseFile,
      files: item.files,
    }),
  );

  const googleEntries: FontCatalogEntry[] = getAvailableFonts().map((item) => {
    const slug = slugifyFontFamily(item.fontFamily);
    const scripts = item.fontFamily.toLowerCase().includes("devanagari")
      ? ["devanagari", "latin"]
      : ["latin"];
    return {
      id: `google-${slug}`,
      family: item.fontFamily,
      source: "google" as const,
      license: "Google Fonts (OFL / Apache 2.0)",
      scripts,
      weights: [400, 500, 600, 700, 800, 900],
      isVariable: false,
      tags: inferGoogleTags(item.fontFamily),
      fallback: DEFAULT_FONT_FALLBACK,
      importName: item.importName,
    };
  });

  // Put Fontshare first (curated 100), followed by all Google Fonts
  return [...fontshareEntries, ...googleEntries];
}

export function getFontCatalog(): readonly FontCatalogEntry[] {
  if (!cachedCatalog) {
    cachedCatalog = buildCatalog();
    cachedById = new Map(cachedCatalog.map((entry) => [entry.id, entry]));
    cachedByFamily = new Map();
    for (const entry of cachedCatalog) {
      const key = entry.family.toLowerCase();
      if (!cachedByFamily.has(key)) {
        cachedByFamily.set(key, entry);
      }
    }
  }
  return cachedCatalog;
}

export function findFontById(id: string): FontCatalogEntry | undefined {
  getFontCatalog();
  return cachedById?.get(id);
}

export function findFontByFamily(family: string): FontCatalogEntry | undefined {
  getFontCatalog();
  return cachedByFamily?.get(family.trim().toLowerCase());
}

export function fontStackForFamily(family: string): string {
  const clean = family.replace(/["']/g, "").trim();
  if (!clean) {
    return DEFAULT_FONT_FALLBACK;
  }
  if (clean.toLowerCase() === "noto sans devanagari") {
    return `"${clean}", sans-serif`;
  }
  return `"${clean}", ${DEFAULT_FONT_FALLBACK}`;
}

export function getAllCatalogTags(): string[] {
  const counts = new Map<string, number>();
  for (const entry of getFontCatalog()) {
    for (const tag of entry.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([tag]) => tag);
}
