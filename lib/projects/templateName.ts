import fontshareManifest from "../../fonts/fontshare.manifest.json";
import {
  seedTemplateIds,
  seedTemplatesById,
  type SeedTemplateId,
} from "@/lib/templates/generatedRegistry";

const fontshareFamilies = new Map(
  fontshareManifest.fonts.map((font) => [font.id, font.family]),
);

export function templateDisplayName(templateId: string | null | undefined): string | null {
  if (!templateId) {
    return null;
  }
  if ((seedTemplateIds as readonly string[]).includes(templateId)) {
    const raw = seedTemplatesById[templateId as SeedTemplateId];
    if (isRecord(raw) && typeof raw.name === "string" && raw.name.trim().length > 0) {
      return raw.name.trim();
    }
  }
  if (!templateId.startsWith("font-")) {
    return null;
  }
  const catalogId = templateId.slice("font-".length);
  const fontshare = fontshareFamilies.get(catalogId);
  if (fontshare) {
    return fontshare;
  }
  if (catalogId.startsWith("google-")) {
    const slug = catalogId.slice("google-".length).replace(/-/g, " ").trim();
    if (slug.length === 0) {
      return null;
    }
    return slug.replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
