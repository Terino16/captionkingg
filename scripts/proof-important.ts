import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "out", "proof-important");
mkdirSync(outDir, { recursive: true });

const templates = ["hot-script", "clean-white", "satoshi-fire-script"] as const;

function timeline(templateId: string) {
  const tokens = [
    { id: "w_0", text: "the" },
    { id: "w_1", text: "decision" },
    { id: "w_2", text: "निर्णय" },
    { id: "w_3", text: "stands" },
  ];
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
        templateOverrides: { specialColor: "#38BDF8" },
        language: "hi",
        direction: "ltr",
        words: tokens.map((token, index) => ({
          ...token,
          startMs: index * 400,
          endMs: index * 400 + 380,
          edited: false,
          important: token.id === "w_1" || token.id === "w_2",
          importantBy: "user",
        })),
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

for (const templateId of templates) {
  const propsPath = path.join(outDir, `${templateId}.props.json`);
  writeFileSync(
    propsPath,
    JSON.stringify({
      template: templateId,
      canvasColor: "#111111",
      timeline: timeline(templateId),
    }),
  );
  const still = path.join(outDir, `${templateId}.png`);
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
