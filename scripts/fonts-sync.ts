import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  FontshareManifest,
  type FontshareManifestEntry,
} from "../lib/fonts/catalog";

const CONCURRENCY = 4;
const MAX_RETRIES = 3;

const ITF_FFL_LICENSE = [
  "ITF Free Font License (Fontshare)",
  "Source: https://www.fontshare.com/licenses/itf-ffl",
  "",
  "This font is distributed via Fontshare under the Indian Type Foundry (ITF) Free Font License.",
  "Permitted: free for personal and commercial use, self-hosting for web/app rendering.",
  "Restricted: do not resell, do not redistribute standalone font files or offer a font download service, do not modify the font binaries.",
  "Always retain this license notice alongside the font files.",
].join("\n");

const SIL_OFL_LICENSE = [
  "SIL Open Font License, Version 1.1",
  "Source: https://scripts.sil.org/OFL",
  "",
  "This font is distributed via Fontshare under the SIL Open Font License (OFL) 1.1.",
  "Permitted: free for personal and commercial use, self-hosting for web/app rendering.",
  "Restricted: do not sell the font software by itself; keep this license notice with the font files.",
].join("\n");

function parseArgs(argv: string[]) {
  let only: Set<string> | null = null;
  let list = false;
  let dryRun = false;
  let google = false;

  for (const arg of argv) {
    if (arg === "--list") {
      list = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--google") {
      google = true;
    } else if (arg.startsWith("--only=")) {
      const ids = arg
        .slice("--only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      only = new Set(ids);
    }
  }
  return { only, list, dryRun, google };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      const arrayBuf = await response.arrayBuffer();
      return Buffer.from(arrayBuf);
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        await sleep(400 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Download failed");
}

async function remoteContentLength(url: string): Promise<number | null> {
  try {
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) return null;
    const len = response.headers.get("content-length");
    return len ? Number(len) : null;
  } catch {
    return null;
  }
}

function licenseTextFor(entry: FontshareManifestEntry): string {
  return entry.license.includes("OFL") ? SIL_OFL_LICENSE : ITF_FFL_LICENSE;
}

async function syncFamily(
  entry: FontshareManifestEntry,
  publicFontsRoot: string,
  dryRun: boolean,
): Promise<{ bytes: number; skipped: boolean }> {
  const dir = path.join(publicFontsRoot, entry.id);
  const licensePath = path.join(dir, entry.licenseFile);

  // Check if already present with matching file sizes + license file
  let allPresent = existsSync(licensePath) && statSync(licensePath).size > 0;
  let existingBytes = 0;

  if (allPresent) {
    for (const file of entry.files) {
      const target = path.join(dir, file.fileName);
      if (!existsSync(target)) {
        allPresent = false;
        break;
      }
      const localSize = statSync(target).size;
      if (localSize <= 0) {
        allPresent = false;
        break;
      }
      const expected = await remoteContentLength(file.sourceUrl);
      if (expected !== null && localSize !== expected) {
        allPresent = false;
        break;
      }
      existingBytes += localSize;
    }
  }

  if (allPresent) {
    return { bytes: existingBytes + statSync(licensePath).size, skipped: true };
  }

  if (dryRun) {
    console.log(
      `[dry-run] would download ${entry.id} (${entry.files.length} woff2 + ${entry.licenseFile})`,
    );
    return { bytes: 0, skipped: false };
  }

  mkdirSync(dir, { recursive: true });
  let totalBytes = 0;

  try {
    for (const file of entry.files) {
      const data = await fetchWithRetry(file.sourceUrl);
      if (data.length === 0) {
        throw new Error(`Empty woff2 downloaded for ${entry.id}/${file.fileName}`);
      }
      writeFileSync(path.join(dir, file.fileName), data);
      totalBytes += data.length;
    }

    const licenseText = licenseTextFor(entry);
    if (licenseText.trim().length === 0) {
      throw new Error(`Missing license text for ${entry.id}`);
    }
    writeFileSync(licensePath, licenseText + "\n", "utf8");
    totalBytes += Buffer.byteLength(licenseText + "\n", "utf8");

    // Refuse to leave a family without its license file
    if (!existsSync(licensePath) || statSync(licensePath).size === 0) {
      throw new Error(`License file verification failed for ${entry.id}`);
    }
    return { bytes: totalBytes, skipped: false };
  } catch (error) {
    // Clean up partial directory so we never leave a family without its license
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

async function runPool<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item !== undefined) {
        await worker(item);
      }
    }
  });
  await Promise.all(runners);
}

async function main() {
  const { only, list, dryRun, google } = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  if (google) {
    const { syncHostedGoogleFonts } = await import("./google-fonts-sync");
    await syncHostedGoogleFonts({
      publicFontsRoot: path.join(root, "public", "fonts"),
      dryRun,
      list,
      only,
    });
    return;
  }
  const manifestPath = path.join(root, "fonts", "fontshare.manifest.json");
  const manifest = FontshareManifest.parse(
    JSON.parse(readFileSync(manifestPath, "utf8")) as unknown,
  );

  if (list) {
    for (const font of manifest.fonts) {
      console.log(
        `${font.id.padEnd(28)} ${font.family.padEnd(24)} ${font.isVariable ? "variable" : "static  "} (${font.files.length} woff2, ${font.license})`,
      );
    }
    console.log(`\nTotal: ${manifest.fonts.length} Fontshare families`);
    return;
  }

  const selected = only
    ? manifest.fonts.filter((f) => only.has(f.id) || only.has(f.slug))
    : manifest.fonts;

  if (selected.length === 0) {
    console.error("No Fontshare families matched --only filter.");
    process.exitCode = 1;
    return;
  }

  const publicFontsRoot = path.join(root, "public", "fonts");
  let totalBytes = 0;
  let downloadedCount = 0;
  let skippedCount = 0;
  const failures: Array<{ id: string; message: string }> = [];

  await runPool(selected, CONCURRENCY, async (entry) => {
    try {
      const result = await syncFamily(entry, publicFontsRoot, dryRun);
      totalBytes += result.bytes;
      if (result.skipped) {
        skippedCount += 1;
      } else {
        downloadedCount += 1;
        if (!dryRun) {
          console.log(`Synced ${entry.id} (${(result.bytes / 1024).toFixed(1)} KB)`);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      failures.push({ id: entry.id, message });
      console.error(`Failed ${entry.id}: ${message}`);
    }
  });

  console.log(
    `\nFontshare sync complete: ${downloadedCount} synced, ${skippedCount} skipped, ${failures.length} failed. Total size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB.`,
  );
  if (failures.length > 0) {
    console.error("\nFailures:");
    for (const f of failures) {
      console.error(`  - ${f.id}: ${f.message}`);
    }
    process.exitCode = 1;
  }
}

void main();
