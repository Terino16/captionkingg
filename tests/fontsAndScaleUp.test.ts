import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeFadeShrinkExit,
  computeScaleUpEntrance,
} from "@/lib/captions/scaleUp";
import {
  findFontById,
  FontCatalogEntry,
  fontshareManifest,
  fontStackForFamily,
  getFontCatalog,
} from "@/lib/fonts/catalog";
import { applyTemplateOverrides } from "@/lib/timeline/overrides";
import { Timeline } from "@/lib/timeline/schema";
import { resolveTemplate, templateIds } from "@/remotion/resolveTemplate";
import { builtinGoogleFontFiles } from "@/lib/fonts/builtinGooglePlan";
import { checkHostedGoogleFiles, checkManifestFiles } from "@/scripts/check-fonts";
import { MIXED_RECIPES, MOTIONS } from "@/templates/recipes";

describe("font catalog and manifest check", () => {
  it("builds a valid catalog with all Fontshare and Google fonts and Devanagari fallback", () => {
    const catalog = getFontCatalog();
    const fontshare = catalog.filter((entry) => entry.source === "fontshare");
    const google = catalog.filter((entry) => entry.source === "google");

    expect(fontshare.length).toBe(fontshareManifest.fonts.length);
    expect(fontshare.length).toBeGreaterThanOrEqual(90);
    expect(google.length).toBeGreaterThan(1000);

    // Validate sample entries from both sources with zod
    for (const sample of [
      findFontById("fontshare-satoshi"),
      findFontById("fontshare-switzer"),
      findFontById("google-inter"),
      findFontById("google-outfit"),
    ]) {
      expect(sample).toBeDefined();
      const parsed = FontCatalogEntry.parse(sample);
      expect(parsed.fallback).toContain("Noto Sans Devanagari");
      expect(fontStackForFamily(parsed.family)).toContain(
        '"Noto Sans Devanagari", sans-serif',
      );
    }
  });

  it("checkManifestFiles detects missing woff2 or license files and passes when present", () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "captionking-fonts-"));
    try {
      const miniManifest = {
        version: 1 as const,
        source: fontshareManifest.source,
        fonts: [fontshareManifest.fonts[0]!],
      };

      const emptyResult = checkManifestFiles(miniManifest, tempDir);
      expect(emptyResult.ok).toBe(false);
      expect(emptyResult.missing.length).toBeGreaterThanOrEqual(2);

      const font = miniManifest.fonts[0]!;
      const fontDir = path.join(tempDir, font.id);
      mkdirSync(fontDir, { recursive: true });
      for (const file of font.files) {
        writeFileSync(path.join(fontDir, file.fileName), "woff2-bytes");
      }
      // Missing license file should still fail
      const noLicense = checkManifestFiles(miniManifest, tempDir);
      expect(noLicense.ok).toBe(false);
      expect(noLicense.missing).toContain(`${font.id}/${font.licenseFile}`);

      writeFileSync(path.join(fontDir, font.licenseFile), "License text");
      const complete = checkManifestFiles(miniManifest, tempDir);
      expect(complete.ok).toBe(true);
      expect(complete.missing).toEqual([]);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("fails when a built-in Google font file is missing locally", () => {
    const files = builtinGoogleFontFiles();
    const families = new Set(files.map((file) => file.family));
    for (const family of [
      "Outfit",
      "Mansalva",
      "Montserrat",
      "Anton",
      "Noto Sans Devanagari",
      "Inter",
      "Fraunces",
      "Playfair Display",
    ]) {
      expect(families.has(family)).toBe(true);
    }
    expect(
      files.some(
        (file) => file.family === "Noto Sans Devanagari" && file.subset === "devanagari",
      ),
    ).toBe(true);
    expect(files.some((file) => file.subset === "cyrillic" || file.subset === "vietnamese")).toBe(
      false,
    );

    const tempDir = mkdtempSync(path.join(os.tmpdir(), "captionking-google-fonts-"));
    try {
      const missing = checkHostedGoogleFiles(files, tempDir);
      expect(missing.ok).toBe(false);
      expect(missing.missing.length).toBeGreaterThan(0);
      expect(missing.missing.some((item) => item.includes("google-inter"))).toBe(true);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("recipe templates", () => {
  it("expands and resolves the 23 mixes, handwritten seeds, and dynamic font templates", () => {
    expect(MIXED_RECIPES.length).toBe(23);
    expect(templateIds.length).toBe(43);

    for (const id of templateIds) {
      const resolved = resolveTemplate(id);
      expect(resolved.id).toBe(id);
      expect(resolved.font.family.length).toBeGreaterThan(0);
    }

    // Dynamic font-as-template resolution
    const satoshi = resolveTemplate("font-fontshare-satoshi");
    expect(satoshi.name).toBe("Satoshi");
    expect(satoshi.font.family).toBe("Satoshi");
    expect(satoshi.animation.in).toBe("scaleUp");

    const inter = resolveTemplate("font-google-inter");
    expect(inter.name).toBe("Inter");
    expect(inter.font.family).toBe("Inter");

    const stars = resolveTemplate("stars");
    expect(stars.name).toBe("Star");
    expect(stars.font.family).toBe("Satoshi");
    expect(stars.font.weight).toBe(900);
    expect(stars.fill).toEqual({ type: "solid", color: "#F6E4A0" });
    expect(stars.looks?.special.fontFamily).toBe("Satoshi");
    expect(stars.stars).toHaveLength(3);
    expect(stars.stars?.every((star) => star.sizePx > 0)).toBe(true);

    expect(resolveTemplate("beth-ellen").font).toMatchObject({
      family: "Beth Ellen",
      weight: 400,
    });
    expect(resolveTemplate("beth-ellen").fill).toEqual({ type: "solid", color: "#E4FF33" });
    expect(resolveTemplate("chewy").font.family).toBe("Chewy");
    expect(resolveTemplate("chewy").fill).toEqual({ type: "solid", color: "#2D22F5" });
    expect(resolveTemplate("sriracha").font.family).toBe("Sriracha");
    expect(resolveTemplate("sriracha").fill).toEqual({ type: "solid", color: "#D2F000" });
    expect(resolveTemplate("caveat").font).toMatchObject({ family: "Caveat", weight: 700 });
    expect(resolveTemplate("caveat").fill).toEqual({ type: "solid", color: "#E8E000" });

    const posterLooks = [
      ["pixelify", "Pixelify Sans", 600, "#FFFFFF"],
      ["pacifico", "Pacifico", 400, "#F4B6D0"],
      ["fredoka", "Fredoka", 600, "#F3B7D4"],
      ["satisfy", "Satisfy", 400, "#7ED0F0"],
      ["varela-round", "Varela Round", 400, "#FFFFFF"],
      ["great-vibes", "Great Vibes", 400, "#F2B4D6"],
      ["inter", "Inter", 600, "#FFFFFF"],
      ["press-start", "Press Start 2P", 400, "#FFFFFF"],
      ["cookie", "Cookie", 400, "#F6C6DC"],
      ["baloo", "Baloo 2", 800, "#FFFFFF"],
      ["silkscreen", "Silkscreen", 700, "#FFFFFF"],
      ["micro-5", "Micro 5", 400, "#C8E85A"],
      ["permanent-marker", "Permanent Marker", 400, "#E4FF33"],
    ] as const;
    for (const [id, family, weight, color] of posterLooks) {
      expect(resolveTemplate(id).font).toMatchObject({ family, weight });
      expect(resolveTemplate(id).fill).toEqual({ type: "solid", color });
    }
    expect(resolveTemplate("permanent-marker").font.casing).toBe("upper");
  });
});

describe("scaleDown and animation overrides", () => {
  it("scaleDown starts above 1 and settles smoothly down to 1 without undershooting", () => {
    const f0 = computeScaleUpEntrance({
      localFrame: 0,
      fps: 30,
      fromScale: 1.24,
      springConfig: { damping: 200, stiffness: 520, mass: 0.7 },
      opacityFrames: 2,
      durationFrames: 4,
    });
    const f4 = computeScaleUpEntrance({
      localFrame: 4,
      fps: 30,
      fromScale: 1.24,
      springConfig: { damping: 200, stiffness: 520, mass: 0.7 },
      opacityFrames: 2,
      durationFrames: 4,
    });
    expect(f0.scale).toBeCloseTo(1.24, 3);
    expect(f4.scale).toBeCloseTo(1, 2);
    expect(f4.scale).toBeGreaterThanOrEqual(1);
  });

  it("applies animationIn and animationSpeed overrides cleanly", () => {
    const base = resolveTemplate("clean-white");
    const fast = applyTemplateOverrides(base, {
      animationIn: "scaleDown",
      animationSpeed: 2.0,
    });
    expect(fast.animation.in).toBe("scaleDown");
    expect(fast.animation.fromScale).toBe(1.24);
    expect(fast.animation.durationMs).toBeLessThan(140);
  });
});

describe("scaleUp animation presets and fadeShrink exit", () => {
  it("smoothScale never exceeds 1 and settles cleanly across frames 0, 3, 6, 10", () => {
    const smooth = MOTIONS.smoothScale;
    const f0 = computeScaleUpEntrance({
      localFrame: 0,
      fps: 30,
      fromScale: smooth.fromScale ?? 0.85,
      springConfig: smooth.spring,
      opacityFrames: smooth.opacityFrames ?? 5,
      durationFrames: 10,
    });
    const f3 = computeScaleUpEntrance({
      localFrame: 3,
      fps: 30,
      fromScale: smooth.fromScale ?? 0.85,
      springConfig: smooth.spring,
      opacityFrames: smooth.opacityFrames ?? 5,
      durationFrames: 10,
    });
    const f6 = computeScaleUpEntrance({
      localFrame: 6,
      fps: 30,
      fromScale: smooth.fromScale ?? 0.85,
      springConfig: smooth.spring,
      opacityFrames: smooth.opacityFrames ?? 5,
      durationFrames: 10,
    });
    const f10 = computeScaleUpEntrance({
      localFrame: 10,
      fps: 30,
      fromScale: smooth.fromScale ?? 0.85,
      springConfig: smooth.spring,
      opacityFrames: smooth.opacityFrames ?? 5,
      durationFrames: 10,
    });

    expect(f0.scale).toBeCloseTo(0.86, 3);
    expect(f0.opacity).toBe(0);
    expect(f3.scale).toBeGreaterThan(f0.scale);
    expect(f3.scale).toBeLessThanOrEqual(1);
    expect(f6.scale).toBeGreaterThanOrEqual(f3.scale);
    expect(f6.scale).toBeLessThanOrEqual(1);
    expect(f6.opacity).toBe(1);
    expect(f10.scale).toBeCloseTo(1, 2);
    expect(f10.scale).toBeLessThanOrEqual(1);

    // Check every frame 0..20 never overshoots 1
    for (let frame = 0; frame <= 20; frame += 1) {
      const s = computeScaleUpEntrance({
        localFrame: frame,
        fps: 30,
        fromScale: 0.85,
        springConfig: smooth.spring,
        opacityFrames: 5,
        durationFrames: 10,
      });
      expect(s.scale).toBeLessThanOrEqual(1);
    }
  });

  it("popScale overshoots slightly then settles to 1 across frames 0, 3, 6, 10, 30", () => {
    const pop = MOTIONS.popScale;
    const at = (localFrame: number) =>
      computeScaleUpEntrance({
        localFrame,
        fps: 30,
        fromScale: pop.fromScale ?? 0.6,
        springConfig: pop.spring,
        opacityFrames: pop.opacityFrames ?? 3,
      });

    const f0 = at(0);
    const f3 = at(3);
    const f6 = at(6);
    const f10 = at(10);
    const f30 = at(30);

    expect(f0.scale).toBeCloseTo(0.65, 3);
    expect(f0.opacity).toBe(0);
    expect(f3.opacity).toBe(1);
    expect(f3.scale).toBeGreaterThan(f0.scale);
    // Overshoots > 1 around frame 4..10
    expect(Math.max(f3.scale, f6.scale, f10.scale)).toBeGreaterThan(1.01);
    // Settles to 1
    expect(f30.scale).toBeCloseTo(1, 2);
  });

  it("fadeShrink fades opacity 1->0 and shrinks scale 1->0.96 over the last 3 frames", () => {
    const before = computeFadeShrinkExit({
      frame: 20,
      lineStartFrame: 0,
      lineEndFrame: 30,
      exitFrames: 3,
    });
    expect(before).toEqual({ opacity: 1, scale: 1 });

    const mid = computeFadeShrinkExit({
      frame: 28,
      lineStartFrame: 0,
      lineEndFrame: 30,
      exitFrames: 3,
    });
    expect(mid.opacity).toBeGreaterThan(0);
    expect(mid.opacity).toBeLessThan(1);
    expect(mid.scale).toBeGreaterThan(0.96);
    expect(mid.scale).toBeLessThan(1);

    const end = computeFadeShrinkExit({
      frame: 30,
      lineStartFrame: 0,
      lineEndFrame: 30,
      exitFrames: 3,
    });
    expect(end.opacity).toBe(0);
    expect(end.scale).toBeCloseTo(0.96, 4);
  });
});

describe("fontId override and backward compatibility", () => {
  it("overrides base font while preserving wordStyles that specify their own fontFamily", () => {
    const hotScript = resolveTemplate("hot-script");
    const overridden = applyTemplateOverrides(hotScript, {
      fontId: "fontshare-satoshi",
    });
    expect(overridden.font.family).toBe("Satoshi");
    // script keeps Mansalva
    expect(overridden.looks?.special.fontFamily).toBe("Mansalva");
  });

  it("leaves saved timelines without fontId completely unchanged", () => {
    const legacyTimeline = Timeline.parse({
      schemaVersion: 1,
      fps: 30,
      width: 1080,
      height: 1920,
      durationMs: 2000,
      tracks: [
        {
          id: "captions",
          type: "captions",
          templateId: "clean-white",
          templateVersion: 1,
          templateOverrides: {},
          language: "en",
          direction: "ltr",
          words: [{ id: "w_0", text: "Hi", startMs: 100, endMs: 400, edited: false }],
          lines: [{ id: "l_0", wordIds: ["w_0"], startMs: 100, endMs: 400 }],
        },
      ],
    });
    const base = resolveTemplate("clean-white");
    const captions = legacyTimeline.tracks[0];
    expect(captions?.type).toBe("captions");
    if (captions?.type === "captions") {
      expect(applyTemplateOverrides(base, captions.templateOverrides)).toBe(base);
    }
  });
});
