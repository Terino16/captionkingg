import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { maxTextScale } from "../lib/timeline/lookScale";
import type { Word } from "../lib/timeline/schema";
import { resolveTemplate } from "../remotion/resolveTemplate";

const root = process.cwd();
const outDir = path.join(root, "out", "proof-controls");
mkdirSync(outDir, { recursive: true });

const tokens = [
  { id: "w_0", text: "the" },
  { id: "w_1", text: "decision" },
  { id: "w_2", text: "निर्णय" },
  { id: "w_3", text: "stands" },
];

const words: Word[] = tokens.map((token) => ({
  ...token,
  startMs: 0,
  endMs: 2000,
  edited: false,
  important: token.id === "w_1" || token.id === "w_2",
  importantBy: "user" as const,
}));

function timeline(templateId: string, overrides: Record<string, number>) {
  return {
    schemaVersion: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs: 2000,
    tracks: [
      {
        id: "captions",
        type: "captions",
        templateId,
        templateVersion: 1,
        templateOverrides: overrides,
        language: "hi",
        direction: "ltr",
        words,
        lines: [
          {
            id: "line-1",
            wordIds: tokens.map((token) => token.id),
            startMs: 0,
            endMs: 2000,
          },
        ],
      },
    ],
  };
}

const templates = ["hot-script", "clean-white"] as const;

for (const templateId of templates) {
  const template = resolveTemplate(templateId);
  const textMax = Math.min(1.6, maxTextScale(template, [{ id: "line", wordIds: words.map((item) => item.id), startMs: 0, endMs: 2000 }], words, 0));
  const variants: Array<{ name: string; overrides: Record<string, number> }> = [
    { name: "default", overrides: {} },
    { name: "special-max", overrides: { textScale: Number(textMax.toFixed(2)) } },
    { name: "special-min", overrides: { textScale: 0.6 } },
    { name: "tracking-plus", overrides: { tracking: 6 } },
    { name: "tracking-minus", overrides: { tracking: -4 } },
    { name: "line-short", overrides: { lineHeightScale: 0.85 } },
    { name: "line-tall", overrides: { lineHeightScale: 1.3 } },
  ];
  for (const variant of variants) {
    const propsPath = path.join(outDir, `${templateId}-${variant.name}.props.json`);
    writeFileSync(
      propsPath,
      JSON.stringify({
        template: templateId,
        canvasColor: "#111111",
        timeline: timeline(templateId, variant.overrides),
      }),
    );
    const still = path.join(outDir, `${templateId}-${variant.name}.png`);
    execFileSync(
      "pnpm",
      [
        "exec",
        "remotion",
        "still",
        "remotion/index.ts",
        "CaptionedVideo",
        still,
        `--props=${propsPath}`,
        "--frame=15",
      ],
      { cwd: root, stdio: "inherit" },
    );
  }
}
