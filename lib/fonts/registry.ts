import { findFontByFamily, fontStackForFamily } from "./catalog";

/**
 * Family names previously registered through @remotion/google-fonts.
 * Files load on demand from public/fonts (see loadFont.ts), so importing
 * this module does not call Google.
 */
export const fontFamilies = {
  Montserrat: "Montserrat",
  Anton: "Anton",
  "Noto Sans Devanagari": "Noto Sans Devanagari",
  Outfit: "Outfit",
  "Caveat Brush": "Caveat Brush",
  Mansalva: "Mansalva",
} as const;

export type RegisteredFontFamily =
  (typeof fontFamilies)[keyof typeof fontFamilies];

const registeredFamilies: ReadonlySet<string> = new Set(
  Object.values(fontFamilies),
);

export function requireFontFamily(family: string): string {
  if (registeredFamilies.has(family) || findFontByFamily(family)) {
    return fontStackForFamily(family);
  }
  throw new Error(`Font "${family}" is not in the font catalog`);
}

export const fontLoad: Promise<void> = Promise.resolve();
