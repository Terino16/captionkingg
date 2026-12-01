import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { builtinGoogleFontFiles, type HostedGoogleFile } from "../lib/fonts/builtinGooglePlan";
import { FontshareManifest, type FontshareManifest as ManifestType } from "../lib/fonts/catalog";

export type FontCheckResult = {
  ok: boolean;
  missing: string[];
};

export function checkManifestFiles(
  manifest: ManifestType,
  publicFontsDir: string,
): FontCheckResult {
  const missing: string[] = [];
  for (const font of manifest.fonts) {
    const dir = path.join(publicFontsDir, font.id);
    const licensePath = path.join(dir, font.licenseFile);
    if (!existsSync(licensePath) || statSync(licensePath).size === 0) {
      missing.push(`${font.id}/${font.licenseFile}`);
    }
    for (const file of font.files) {
      const filePath = path.join(dir, file.fileName);
      if (!existsSync(filePath) || statSync(filePath).size === 0) {
        missing.push(`${font.id}/${file.fileName}`);
      }
    }
  }
  return { ok: missing.length === 0, missing };
}

export function checkHostedGoogleFiles(
  files: readonly Pick<HostedGoogleFile, "id" | "fileName" | "licenseFile">[],
  publicFontsDir: string,
): FontCheckResult {
  const missing: string[] = [];
  const checkedLicenses = new Set<string>();
  for (const file of files) {
    const filePath = path.join(publicFontsDir, file.id, file.fileName);
    if (!existsSync(filePath) || statSync(filePath).size === 0) {
      missing.push(`${file.id}/${file.fileName}`);
    }
    const licenseKey = `${file.id}/${file.licenseFile}`;
    if (checkedLicenses.has(licenseKey)) {
      continue;
    }
    checkedLicenses.add(licenseKey);
    const licensePath = path.join(publicFontsDir, file.id, file.licenseFile);
    if (!existsSync(licensePath) || statSync(licensePath).size === 0) {
      missing.push(licenseKey);
    }
  }
  return { ok: missing.length === 0, missing };
}

if (require.main === module) {
  const root = process.cwd();
  const manifestPath = path.join(root, "fonts", "fontshare.manifest.json");
  const manifest = FontshareManifest.parse(
    JSON.parse(readFileSync(manifestPath, "utf8")) as unknown,
  );
  const publicFontsDir = path.join(root, "public", "fonts");
  const fontshare = checkManifestFiles(manifest, publicFontsDir);
  const googleFiles = builtinGoogleFontFiles();
  const google = checkHostedGoogleFiles(googleFiles, publicFontsDir);
  let failed = false;
  if (!fontshare.ok) {
    failed = true;
    console.error(
      `Missing ${fontshare.missing.length} Fontshare file(s) in public/fonts/. Run "pnpm fonts:sync" before deploying the Remotion site.`,
    );
    console.error(`First missing: ${fontshare.missing.slice(0, 10).join(", ")}`);
  } else {
    console.log(`All ${manifest.fonts.length} Fontshare families present in public/fonts/.`);
  }
  if (!google.ok) {
    failed = true;
    console.error(
      `Missing ${google.missing.length} Google font file(s) referenced by a built-in template. Run "pnpm fonts:sync --google" before deploying the Remotion site.`,
    );
    console.error(`First missing: ${google.missing.slice(0, 10).join(", ")}`);
  } else {
    console.log(
      `All ${googleFiles.length} built-in Google font files present in public/fonts/.`,
    );
  }
  if (failed) {
    process.exit(1);
  }
}
