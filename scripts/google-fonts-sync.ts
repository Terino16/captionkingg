import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  builtinGoogleFontFiles,
  type HostedGoogleFile,
} from "../lib/fonts/builtinGooglePlan";
import { parseGoogleFontCss } from "../lib/fonts/googleCss";

const CONCURRENCY = 4;
const MAX_RETRIES = 3;
const CSS_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

const GOOGLE_OFL = [
  "SIL Open Font License, Version 1.1",
  "Source: https://openfontlicense.org",
  "Fonts: https://fonts.google.com",
  "",
  "These font files were downloaded unmodified from the Google Fonts CSS API.",
  "They are licensed under the SIL Open Font License 1.1.",
  "Permitted: free for personal and commercial use, including self-hosting for web and video rendering.",
  "Restricted: do not sell the font software by itself. Keep this license with the font files.",
].join("\n");

type SyncOptions = {
  publicFontsRoot: string;
  dryRun: boolean;
  list: boolean;
  only: Set<string> | null;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string, headers?: Record<string, string>): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        await sleep(400 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Download failed");
}

async function runPool<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item !== undefined) {
        await worker(item);
      }
    }
  });
  await Promise.all(runners);
}

function cssUrl(family: string, files: readonly HostedGoogleFile[]): string {
  const name = family.trim().replace(/ /g, "+");
  const weights = Array.from(new Set(files.map((file) => file.weight))).sort(
    (left, right) => Number(left) - Number(right),
  );
  const italic = files.some((file) => file.style === "italic");
  if (italic) {
    const pairs = weights.flatMap((weight) => [`0,${weight}`, `1,${weight}`]);
    return `https://fonts.googleapis.com/css2?family=${name}:ital,wght@${pairs.join(";")}&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${name}:wght@${weights.join(";")}&display=swap`;
}

function familyReady(dir: string, files: readonly HostedGoogleFile[]): boolean {
  const licensePath = path.join(dir, "OFL.txt");
  if (!existsSync(licensePath) || statSync(licensePath).size === 0) {
    return false;
  }
  return files.every((file) => {
    const target = path.join(dir, file.fileName);
    return existsSync(target) && statSync(target).size > 0;
  });
}

function bytesOnDisk(dir: string, files: readonly HostedGoogleFile[]): number {
  let total = 0;
  const licensePath = path.join(dir, "OFL.txt");
  if (existsSync(licensePath)) {
    total += statSync(licensePath).size;
  }
  for (const file of files) {
    const target = path.join(dir, file.fileName);
    if (existsSync(target)) {
      total += statSync(target).size;
    }
  }
  return total;
}

export async function syncHostedGoogleFonts(options: SyncOptions): Promise<void> {
  const plan = builtinGoogleFontFiles().filter((file) => {
    if (!options.only) {
      return true;
    }
    return options.only.has(file.id) || options.only.has(file.family);
  });
  const byFamily = new Map<string, HostedGoogleFile[]>();
  for (const file of plan) {
    const group = byFamily.get(file.family) ?? [];
    group.push(file);
    byFamily.set(file.family, group);
  }

  if (options.list) {
    for (const [family, files] of byFamily) {
      console.log(
        `${files[0]?.id ?? family}  ${family}  (${files.map((file) => `${file.subset}/${file.style}/${file.weight}`).join(", ")})`,
      );
    }
    console.log(`\nTotal: ${byFamily.size} Google families, ${plan.length} woff2 files`);
    return;
  }

  if (plan.length === 0) {
    console.error("No Google families matched --only filter.");
    process.exitCode = 1;
    return;
  }

  let totalBytes = 0;
  let downloadedFiles = 0;
  let skippedFamilies = 0;
  const failures: Array<{ family: string; message: string }> = [];

  await runPool(Array.from(byFamily.entries()), CONCURRENCY, async ([family, files]) => {
    const id = files[0]?.id;
    if (!id) {
      return;
    }
    const dir = path.join(options.publicFontsRoot, id);
    if (familyReady(dir, files)) {
      skippedFamilies += 1;
      totalBytes += bytesOnDisk(dir, files);
      return;
    }
    if (options.dryRun) {
      console.log(`[dry-run] would download ${id} (${files.length} woff2 + OFL.txt)`);
      return;
    }
    try {
      const css = (
        await fetchWithRetry(cssUrl(family, files), { "User-Agent": CSS_USER_AGENT })
      ).toString("utf8");
      const faces = parseGoogleFontCss(css);
      mkdirSync(dir, { recursive: true });
      for (const file of files) {
        const target = path.join(dir, file.fileName);
        if (existsSync(target) && statSync(target).size > 0) {
          continue;
        }
        const face = faces.find(
          (item) =>
            item.subset === file.subset &&
            item.style === file.style &&
            item.weight === file.weight,
        );
        if (!face) {
          throw new Error(
            `Google CSS has no ${file.subset} ${file.style} ${file.weight} face for ${family}`,
          );
        }
        const data = await fetchWithRetry(face.url);
        if (data.length === 0) {
          throw new Error(`Empty woff2 downloaded for ${id}/${file.fileName}`);
        }
        writeFileSync(target, data);
        downloadedFiles += 1;
      }
      const licensePath = path.join(dir, "OFL.txt");
      if (!existsSync(licensePath) || statSync(licensePath).size === 0) {
        writeFileSync(licensePath, `${GOOGLE_OFL}\n`, "utf8");
      }
      if (!familyReady(dir, files)) {
        throw new Error(`Font files for ${family} are still incomplete after download`);
      }
      const size = bytesOnDisk(dir, files);
      totalBytes += size;
      console.log(`Synced ${id} (${(size / 1024).toFixed(1)} KB)`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      failures.push({ family, message });
      console.error(`Failed ${family}: ${message}`);
    }
  });

  console.log(
    `\nGoogle font sync complete: ${downloadedFiles} files downloaded, ${skippedFamilies} families skipped, ${failures.length} failed. Total size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB.`,
  );
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  const root = process.cwd();
  void syncHostedGoogleFonts({
    publicFontsRoot: path.join(root, "public", "fonts"),
    dryRun: process.argv.includes("--dry-run"),
    list: process.argv.includes("--list"),
    only: null,
  });
}
