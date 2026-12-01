import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";

const phase = process.argv[2] === "after" ? "after" : "before";
const root = process.cwd();
const outDir = path.join(root, "out", "proof-glow", phase);
mkdirSync(outDir, { recursive: true });

const backgrounds = [
  { id: "dark", color: "#111111" },
  { id: "mid", color: "#8A8A8A" },
  { id: "bright", color: "#F4F4F4" },
] as const;

function captionTimeline(durationMs: number, accentOnly: boolean) {
  const words = accentOnly
    ? [
        {
          id: "w-accent",
          text: "Burnout",
          startMs: 0,
          endMs: durationMs,
          edited: false,
          style: "script",
          role: "accent",
          styleSource: "manual",
        },
      ]
    : [
        {
          id: "w-strong",
          text: "$30k",
          startMs: 0,
          endMs: durationMs,
          edited: false,
          style: "hot",
          role: "strong",
          styleSource: "manual",
        },
        {
          id: "w-accent",
          text: "Burnout",
          startMs: 0,
          endMs: durationMs,
          edited: false,
          style: "script",
          role: "accent",
          styleSource: "manual",
        },
      ];
  return {
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs,
    tracks: [
      {
        id: "captions",
        type: "captions",
        templateId: "hot-script",
        templateVersion: 1,
        templateOverrides: {},
        language: "en",
        direction: "ltr",
        words,
        lines: [
          {
            id: "line-1",
            wordIds: words.map((word) => word.id),
            startMs: 0,
            endMs: durationMs,
          },
        ],
      },
    ],
  };
}

function propsFor(color: string, durationMs: number, accentOnly: boolean) {
  return {
    template: "hot-script",
    canvasColor: color,
    timeline: captionTimeline(durationMs, accentOnly),
  };
}

function writeProps(
  name: string,
  color: string,
  durationMs: number,
  accentOnly = false,
): string {
  const file = path.join(outDir, name);
  writeFileSync(file, JSON.stringify(propsFor(color, durationMs, accentOnly)));
  return file;
}

function run(args: string[]) {
  execFileSync("pnpm", ["exec", "remotion", ...args], {
    cwd: root,
    stdio: "inherit",
  });
}

type Decoded = { width: number; height: number; data: Uint8Array; channels: number };

function decodePng(filePath: string): Decoded {
  const buf = readFileSync(filePath);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const start = offset + 8;
    const end = start + length;
    if (type === "IHDR") {
      width = buf.readUInt32BE(start);
      height = buf.readUInt32BE(start + 4);
      bitDepth = buf.readUInt8(start + 8);
      colorType = buf.readUInt8(start + 9);
    } else if (type === "IDAT") {
      idat.push(buf.subarray(start, end));
    } else if (type === "IEND") {
      break;
    }
    offset = end + 4;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG ${filePath}`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const out = new Uint8Array(height * stride);
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src++] ?? 0;
    const row = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[src++] ?? 0;
      const left = x >= channels ? (out[row + x - channels] ?? 0) : 0;
      const up = y > 0 ? (out[row - stride + x] ?? 0) : 0;
      const upLeft =
        x >= channels && y > 0 ? (out[row - stride + x - channels] ?? 0) : 0;
      let next = value;
      if (filter === 1) next = (value + left) & 255;
      else if (filter === 2) next = (value + up) & 255;
      else if (filter === 3) next = (value + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const estimate = left + up - upLeft;
        const pa = Math.abs(estimate - left);
        const pb = Math.abs(estimate - up);
        const pc = Math.abs(estimate - upLeft);
        const predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        next = (value + predictor) & 255;
      }
      out[row + x] = next;
    }
  }
  return { width, height, data: out, channels };
}

function cropEdge(stillPath: string, cropPath: string, background: string) {
  const png = decodePng(stillPath);
  const bg = background.replace("#", "");
  const br = Number.parseInt(bg.slice(0, 2), 16);
  const bgG = Number.parseInt(bg.slice(2, 4), 16);
  const bb = Number.parseInt(bg.slice(4, 6), 16);
  let minX = png.width;
  let minY = png.height;
  let maxX = 0;
  let maxY = 0;
  const { channels, data, width } = png;
  for (let y = 0; y < png.height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * channels;
      const dr = Math.abs((data[i] ?? 0) - br);
      const dg = Math.abs((data[i + 1] ?? 0) - bgG);
      const db = Math.abs((data[i + 2] ?? 0) - bb);
      if (dr + dg + db > 48) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    console.warn(`No caption pixels found in ${stillPath}`);
    return;
  }
  const size = 140;
  const left = Math.max(0, minX - 8);
  const top = Math.max(0, Math.round((minY + maxY) / 2 - size / 2));
  execFileSync(
    "sips",
    [
      "-c",
      String(size),
      String(size),
      "--cropOffset",
      String(top),
      String(left),
      stillPath,
      "--out",
      cropPath,
    ],
    { stdio: "inherit" },
  );
  execFileSync("sips", ["-z", "420", "420", cropPath, "--out", cropPath], {
    stdio: "inherit",
  });
}

const stillStarted = Date.now();
for (const background of backgrounds) {
  for (const accentOnly of [false, true]) {
    const suffix = accentOnly ? `-accent-${background.id}` : `-${background.id}`;
    const props = writeProps(
      `props${suffix}.json`,
      background.color,
      3000,
      accentOnly,
    );
    const still = path.join(outDir, `hot-script${suffix}.png`);
    run([
      "still",
      "remotion/index.ts",
      "CaptionedVideo",
      still,
      `--props=${props}`,
      "--frame=24",
    ]);
    cropEdge(
      still,
      path.join(outDir, `hot-script${suffix}-edge-3x.png`),
      background.color,
    );
  }
}
const stillMs = Date.now() - stillStarted;

const reelProps = writeProps("props-reel.json", "#111111", 30000);
const reelStarted = Date.now();
run([
  "render",
  "remotion/index.ts",
  "CaptionedVideo",
  path.join(outDir, "reel-30s.mp4"),
  `--props=${reelProps}`,
]);
const reelMs = Date.now() - reelStarted;

const report = {
  phase,
  stillMs,
  reelMs,
  reelSeconds: 30,
  note: "Captions only, 1080x1920, 30 fps, Hot Script strong + accent visible the whole reel.",
};
writeFileSync(path.join(outDir, "timing.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
