import type { Word } from "../timeline/schema";
import type { AutoStyleRule } from "../timeline/template";

const NUMBER_TOKEN_PATTERN = /[\d$€£¥₹%]/;

export function matchesAutoStyleRule(
  text: string,
  rule: AutoStyleRule,
): boolean {
  if (rule.match === "number") {
    return NUMBER_TOKEN_PATTERN.test(text);
  }
  return false;
}

/**
 * Assigns word.style from template autoStyles at track build time.
 * Existing word.style values are preserved, and script styles are never auto-assigned.
 */
export function applyAutoStyles(
  words: readonly Word[],
  rules?: readonly AutoStyleRule[],
): Word[] {
  if (!rules || rules.length === 0) {
    return [...words];
  }
  return words.map((word) => {
    if (word.style !== undefined) {
      return word;
    }
    for (const rule of rules) {
      if (matchesAutoStyleRule(word.text, rule)) {
        return { ...word, style: rule.style };
      }
    }
    return word;
  });
}
