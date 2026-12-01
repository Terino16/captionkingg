import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";

type Box = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  pixels: number;
};

type DecodedPng = {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
};

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(filePath: string): DecodedPng {
  const buf = readFileSync(filePath);
  let offset = 8; // skip PNG signature
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (type === "IHDR") {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf.readUInt8(dataStart + 8);
      colorType = buf.readUInt8(dataStart + 9);
    } else if (type === "IDAT") {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`,
    );
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const out = new Uint8Array(height * stride);

  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src++] ?? 0;
    const rowOffset = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[src++] ?? 0;
      const a = x >= channels ? (out[rowOffset + x - channels] ?? 0) : 0;
      const b = y > 0 ? (out[rowOffset - stride + x] ?? 0) : 0;
      const c =
        x >= channels && y > 0
          ? (out[rowOffset - stride + x - channels] ?? 0)
          : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      out[rowOffset + x] = recon;
    }
  }

  return { width, height, channels, data: out };
}

function measureLowerHalfBoxes(png: DecodedPng): {
  white: Box | null;
  red: Box | null;
} {
  const startY = Math.floor(png.height / 2);
  let wMinX = Infinity;
  let wMaxX = -1;
  let wMinY = Infinity;
  let wMaxY = -1;
  let wCount = 0;

  let rMinX = Infinity;
  let rMaxX = -1;
  let rMinY = Infinity;
  let rMaxY = -1;
  let rCount = 0;

  for (let y = startY; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const idx = (y * png.width + x) * png.channels;
      const r = png.data[idx] ?? 0;
      const g = png.data[idx + 1] ?? 0;
      const b = png.data[idx + 2] ?? 0;

      if (r > 235 && g > 235 && b > 235) {
        wCount += 1;
        if (x < wMinX) wMinX = x;
        if (x > wMaxX) wMaxX = x;
        if (y < wMinY) wMinY = y;
        if (y > wMaxY) wMaxY = y;
      }

      if (r > 200 && g < 70 && b < 70) {
        rCount += 1;
        if (x < rMinX) rMinX = x;
        if (x > rMaxX) rMaxX = x;
        if (y < rMinY) rMinY = y;
        if (y > rMaxY) rMaxY = y;
      }
    }
  }

  const makeBox = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    pixels: number,
  ): Box | null => {
    if (pixels === 0) return null;
    return {
      minX,
      maxX,
      minY,
      maxY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      centerX: (minX + maxX) / 2,
      pixels,
    };
  };

  return {
    white: makeBox(wMinX, wMaxX, wMinY, wMaxY, wCount),
    red: makeBox(rMinX, rMaxX, rMinY, rMaxY, rCount),
  };
}

type CheckResult = {
  label: string;
  actual: string;
  target: string;
  pass: boolean;
};

function withinPct(actual: number, target: number, pct: number): boolean {
  return Math.abs(actual - target) <= target * pct;
}

function withinPx(actual: number, target: number, tol: number): boolean {
  return Math.abs(actual - target) <= tol;
}

function main() {
  const root = process.cwd();
  const fixturePath = path.join(
    root,
    "fixtures",
    "reference-style.timeline.json",
  );
  const outDir = path.join(root, ".tmp-measure");
  mkdirSync(outDir, { recursive: true });

  const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
    template: string;
    timeline: {
      fps: number;
      tracks: Array<{ type: string; clips?: unknown[] }>;
    };
  };

  // Strip video clips for black-background caption pixel measurement so video
  // background colors never pollute white/red glyph bounding boxes.
  const measureProps = {
    template: "hot-script",
    timeline: {
      ...fixture.timeline,
      tracks: fixture.timeline.tracks.map((track) =>
        track.type === "video" ? { ...track, clips: [] } : track,
      ),
    },
  };
  const propsFile = path.join(outDir, "measure-props.json");
  writeFileSync(propsFile, JSON.stringify(measureProps), "utf8");

  const timestamps = [2500, 1300, 6400, 7800] as const;
  const fps = fixture.timeline.fps;
  const boxesByMs = new Map<number, { white: Box | null; red: Box | null }>();

  for (const ms of timestamps) {
    const frame = Math.round((ms / 1000) * fps);
    const outPng = path.join(outDir, `still-${ms}ms.png`);
    execFileSync(
      "npx",
      [
        "remotion",
        "still",
        "remotion/index.ts",
        "CaptionedVideo",
        outPng,
        `--frame=${frame}`,
        `--props=${propsFile}`,
        "--quiet",
      ],
      { cwd: root, stdio: "inherit" },
    );
    const decoded = decodePng(outPng);
    boxesByMs.set(ms, measureLowerHalfBoxes(decoded));
  }

  const checks: CheckResult[] = [];
  const push = (label: string, actual: string, target: string, pass: boolean) => {
    checks.push({ label, actual, target, pass });
  };

  // 1. 2500 ms: "to go all in"
  const b2500 = boxesByMs.get(2500)!;
  push(
    '2500ms white "to go all in" width',
    String(b2500.white?.width ?? "none"),
    "657 (±6%)",
    b2500.white !== null && withinPct(b2500.white.width, 657, 0.06),
  );
  push(
    '2500ms white "to go all in" bottom y',
    String(b2500.white?.maxY ?? "none"),
    "1581 (±20)",
    b2500.white !== null && withinPx(b2500.white.maxY, 1581, 20),
  );
  push(
    '2500ms white "to go all in" centerX',
    b2500.white ? b2500.white.centerX.toFixed(1) : "none",
    "540 (±20)",
    b2500.white !== null && withinPx(b2500.white.centerX, 540, 20),
  );

  // 2. 1300 ms: "$30,000" + "Business"
  const b1300 = boxesByMs.get(1300)!;
  push(
    '1300ms red "$30,000" width',
    String(b1300.red?.width ?? "none"),
    "710 (±6%)",
    b1300.red !== null && withinPct(b1300.red.width, 710, 0.06),
  );
  push(
    '1300ms red "$30,000" top y',
    String(b1300.red?.minY ?? "none"),
    "1353 (±25)",
    b1300.red !== null && withinPx(b1300.red.minY, 1353, 25),
  );
  push(
    '1300ms white script "Business" width',
    String(b1300.white?.width ?? "none"),
    "443 (±8%)",
    b1300.white !== null && withinPct(b1300.white.width, 443, 0.08),
  );
  push(
    '1300ms "Business" overlaps lower part of "$30,000"',
    b1300.white && b1300.red
      ? `white.minY=${b1300.white.minY} < red.maxY=${b1300.red.maxY}`
      : "missing",
    "white.minY < red.maxY",
    b1300.white !== null &&
      b1300.red !== null &&
      b1300.white.minY < b1300.red.maxY,
  );

  // 3. 6400 ms: "And to" / "Be honest" / "the decision"
  const b6400 = boxesByMs.get(6400)!;
  push(
    '6400ms red "the decision" width',
    String(b6400.red?.width ?? "none"),
    "528 (±8%)",
    b6400.red !== null && withinPct(b6400.red.width, 528, 0.08),
  );
  push(
    '6400ms white lines top y',
    String(b6400.white?.minY ?? "none"),
    "1250 (±25)",
    b6400.white !== null && withinPx(b6400.white.minY, 1250, 25),
  );
  push(
    '6400ms white lines bottom y',
    String(b6400.white?.maxY ?? "none"),
    "1446 (±25)",
    b6400.white !== null && withinPx(b6400.white.maxY, 1446, 25),
  );

  // 4. 7800 ms: "Pure" + "Burnout."
  const b7800 = boxesByMs.get(7800)!;
  push(
    '7800ms white "Pure" width',
    String(b7800.white?.width ?? "none"),
    "250 (±6%)",
    b7800.white !== null && withinPct(b7800.white.width, 250, 0.06),
  );
  push(
    '7800ms white "Pure" top y',
    String(b7800.white?.minY ?? "none"),
    "1364 (±25)",
    b7800.white !== null && withinPx(b7800.white.minY, 1364, 25),
  );
  push(
    '7800ms white "Pure" bottom y',
    String(b7800.white?.maxY ?? "none"),
    "1448 (±25)",
    b7800.white !== null && withinPx(b7800.white.maxY, 1448, 25),
  );
  push(
    '7800ms red "Burnout." width',
    String(b7800.red?.width ?? "none"),
    "518 (±8%)",
    b7800.red !== null && withinPct(b7800.red.width, 518, 0.08),
  );
  push(
    '7800ms red "Burnout." top y',
    String(b7800.red?.minY ?? "none"),
    "1422 (±25)",
    b7800.red !== null && withinPx(b7800.red.minY, 1422, 25),
  );
  push(
    '7800ms red "Burnout." bottom y',
    String(b7800.red?.maxY ?? "none"),
    "1595 (±25)",
    b7800.red !== null && withinPx(b7800.red.maxY, 1595, 25),
  );

  console.log("\nCaption Measurement Results (hot-script):\n");
  for (const check of checks) {
    const status = check.pass ? "PASS" : "FAIL";
    console.log(
      `[${status}] ${check.label.padEnd(46)} actual=${check.actual.padEnd(28)} target=${check.target}`,
    );
  }

  const failed = checks.filter((c) => !c.pass).length;
  console.log(`\nSummary: ${checks.length - failed}/${checks.length} passed`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
