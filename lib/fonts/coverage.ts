import { findFontByFamily } from "./catalog";

export type TextScript = "latin" | "devanagari" | "other";

const DEVANAGARI = /\p{Script=Devanagari}/u;
const LATIN = /\p{Script=Latin}/u;

export function dominantScript(text: string): TextScript {
  if (DEVANAGARI.test(text)) {
    return "devanagari";
  }
  if (LATIN.test(text)) {
    return "latin";
  }
  return "other";
}

export function graphemeLength(text: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return [...segmenter.segment(text)].length;
  }
  return Array.from(text).length;
}

export function fontCoversScript(family: string, script: TextScript): boolean {
  if (script === "other") {
    return true;
  }
  const entry = findFontByFamily(family);
  if (!entry) {
    return script === "latin";
  }
  const scripts = entry.scripts.map((item) => item.toLowerCase());
  if (script === "devanagari") {
    return scripts.some((item) => item.includes("devanagari"));
  }
  return scripts.some((item) => item.includes("latin") || item === "latn");
}

export function fontHasItalic(family: string): boolean {
  const entry = findFontByFamily(family);
  if (!entry) {
    return false;
  }
  const familyName = entry.family.toLowerCase();
  if (familyName.includes("italic")) {
    return true;
  }
  return entry.tags.some((tag) => tag.toLowerCase().includes("italic"));
}

export function coveringFont(
  preferred: string | undefined,
  text: string,
  baseFamily: string,
): string {
  const script = dominantScript(text);
  const chain = [preferred, baseFamily, "Noto Sans Devanagari"].filter(
    (family): family is string => Boolean(family),
  );
  if (script === "other") {
    return preferred ?? baseFamily;
  }
  for (const family of chain) {
    if (fontCoversScript(family, script)) {
      return family;
    }
  }
  if (script === "devanagari") {
    return "Noto Sans Devanagari";
  }
  return baseFamily;
}
