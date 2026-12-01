import {
  catalogFontIdFromTemplateId,
  resolveFontTemplateById,
} from "../lib/templates/fontTemplate";
import {
  seedTemplateIds,
  seedTemplatesById,
  type SeedTemplateId,
} from "../lib/templates/generatedRegistry";
import { findFontById } from "../lib/fonts/catalog";
import { collapseSingleFontLooks } from "../lib/templates/resolveRoleLook";
import { CaptionTemplate } from "../lib/timeline/template";
import type { CaptionTemplate as CaptionTemplateType } from "../lib/timeline/template";

export const templateIds = seedTemplateIds;
export type { SeedTemplateId };
export type TemplateId = string;

export function isSeedTemplateId(value: string): value is SeedTemplateId {
  return (seedTemplateIds as readonly string[]).includes(value);
}

export function isTemplateId(value: string): value is TemplateId {
  if (isSeedTemplateId(value)) {
    return true;
  }
  const fontId = catalogFontIdFromTemplateId(value);
  return fontId !== null && findFontById(fontId) !== undefined;
}

export function resolveTemplate(template: unknown): CaptionTemplateType {
  if (typeof template === "string") {
    if (isSeedTemplateId(template)) {
      return collapseSingleFontLooks(CaptionTemplate.parse(seedTemplatesById[template]));
    }
    const fontTemplate = resolveFontTemplateById(template);
    if (fontTemplate) {
      return collapseSingleFontLooks(fontTemplate);
    }
    throw new Error(`Unknown template "${template}"`);
  }
  return collapseSingleFontLooks(CaptionTemplate.parse(template));
}
