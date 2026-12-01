import {
  findFontByFamily,
  findFontById,
  googleCatalogIdForFamily,
  slugifyFontFamily,
} from "./catalog";

/**
 * Fontshare also ships a few families we previously loaded from Google
 * (the registry called @remotion/google-fonts for these). Keep hosting
 * those from the Google files so exports match the faces already in use.
 */
const GOOGLE_EVEN_IF_FONTSHARE = new Set(["outfit", "montserrat", "anton"]);

export const DEFAULT_FONT_WEIGHTS = ["400", "700"] as const;

export function googleSubsetsForFamily(family: string): readonly string[] {
  if (family.trim().toLowerCase() === "noto sans devanagari") {
    return ["devanagari", "latin"];
  }
  return ["latin"];
}

export function prefersHostedGoogle(family: string): boolean {
  const entry = findFontByFamily(family);
  if (entry?.source === "google") {
    return true;
  }
  if (GOOGLE_EVEN_IF_FONTSHARE.has(family.trim().toLowerCase())) {
    return findFontById(googleCatalogIdForFamily(family)) !== undefined;
  }
  return false;
}

export function hostedGoogleFileName(
  family: string,
  subset: string,
  style: "normal" | "italic",
  weight: string,
): string {
  return `${slugifyFontFamily(family)}-${subset}-${style}-${weight}.woff2`;
}

export function hostedGoogleRelPath(
  family: string,
  subset: string,
  style: "normal" | "italic",
  weight: string,
): string {
  return `fonts/${googleCatalogIdForFamily(family)}/${hostedGoogleFileName(family, subset, style, weight)}`;
}
