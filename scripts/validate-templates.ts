import { fontCoversScript } from "../lib/fonts/coverage";
import { findFontByFamily } from "../lib/fonts/catalog";
import { fallbackLook, specialFontFamily } from "../lib/templates/resolveRoleLook";
import { seedTemplateIds, seedTemplatesById } from "../lib/templates/generatedRegistry";
import { resolveEffectLayers, type EffectSource } from "../lib/templates/effectLayers";
import { CaptionTemplate, type CaptionTemplate as Template } from "../lib/timeline/template";

export type TemplateValidation = {
  id: string;
  ok: boolean;
  problems: string[];
  warnings: string[];
};

function effectWarnings(id: string, label: string, source: EffectSource): string[] {
  return resolveEffectLayers(source).warnings.map(
    (warning) => `${id}: ${label}: ${warning}`,
  );
}

function fontProblem(id: string, family: string | undefined, label: string): string | null {
  if (!family) {
    return `${id}: ${label} font is missing`;
  }
  if (!findFontByFamily(family)) {
    return `${id}: ${label} font "${family}" is not in the font manifest`;
  }
  return null;
}

export function validateTemplate(id: string, raw: unknown): TemplateValidation {
  const problems: string[] = [];
  const parsed = CaptionTemplate.safeParse(raw);
  if (!parsed.success) {
    return {
      id,
      ok: false,
      problems: [`${id}: template JSON failed validation`],
      warnings: [],
    };
  }
  const template: Template = parsed.data;
  const base = fontProblem(id, template.font.family, "base");
  if (base) {
    problems.push(base);
  }
  if (!template.looks) {
    problems.push(`${id}: looks are missing`);
  } else {
    const special = specialFontFamily(template);
    const specialFont = fontProblem(id, special, "special");
    if (specialFont) {
      problems.push(specialFont);
    } else if (
      special !== template.font.family &&
      !fontCoversScript(special, "latin")
    ) {
      problems.push(`${id}: special font "${special}" does not cover Latin`);
    }
    const normalFamily = template.looks.normal.fontFamily;
    if (normalFamily) {
      const normalFont = fontProblem(id, normalFamily, "normal");
      if (normalFont) {
        problems.push(normalFont);
      }
    }
  }
  try {
    fallbackLook(template, "strong");
    fallbackLook(template, "accent");
  } catch {
    problems.push(`${id}: look fallback could not be derived`);
  }
  const warnings = [
    ...effectWarnings(id, "base", {
      glow: template.glow,
      shadows: template.shadows,
      sizePx: template.font.sizePx,
      fill: template.fill,
    }),
  ];
  const looks = [
    ["normal", template.looks?.normal],
    ["special", template.looks?.special],
  ] as const;
  for (const [label, look] of looks) {
    if (!look) {
      continue;
    }
    warnings.push(
      ...effectWarnings(id, label, {
        glowLayers: look.glowLayers,
        dropShadow: look.dropShadow,
        glow: look.glow,
        shadows: look.shadows,
        sizePx: look.sizePx ?? template.font.sizePx,
        fill: look.fill ?? template.fill,
      }),
    );
  }
  for (const [styleId, style] of Object.entries(template.wordStyles ?? {})) {
    warnings.push(
      ...effectWarnings(id, `wordStyles.${styleId}`, {
        glowLayers: style.glowLayers,
        dropShadow: style.dropShadow,
        glow: style.glow,
        shadows: style.shadows,
        sizePx: style.sizePx ?? template.font.sizePx,
        fill: style.fill ?? template.fill,
      }),
    );
  }
  return { id, ok: problems.length === 0, problems, warnings };
}

export function validateAllTemplates(): TemplateValidation[] {
  return seedTemplateIds.map((id) => validateTemplate(id, seedTemplatesById[id]));
}

function main() {
  const results = validateAllTemplates();
  for (const result of results) {
    for (const warning of result.warnings) {
      console.warn(`warn ${warning}`);
    }
    if (result.ok) {
      console.log(`ok ${result.id}`);
    } else {
      for (const problem of result.problems) {
        console.error(problem);
      }
    }
  }
  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    console.error(`${failed.length} template${failed.length === 1 ? "" : "s"} failed validation`);
    process.exit(1);
  }
  console.log(`${results.length} templates valid`);
}

if (process.argv[1]?.includes("validate-templates")) {
  main();
}
