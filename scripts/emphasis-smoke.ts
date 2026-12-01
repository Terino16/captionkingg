import { runEmphasis } from "../lib/emphasis/chain";
import type { Word } from "../lib/timeline/schema";

function wordsFrom(text: string): Word[] {
  return text.split(/\s+/).map((token, index) => ({
    id: `w_${index}`,
    text: token,
    startMs: index * 200,
    endMs: index * 200 + 160,
    edited: false,
  }));
}

async function run(label: string, text: string) {
  const list = wordsFrom(text);
  const started = Date.now();
  const result = await runEmphasis(
    {
      words: list,
      lines: [
        {
          id: "line",
          wordIds: list.map((word) => word.id),
          startMs: 0,
          endMs: list.length * 200,
        },
      ],
    },
    "balanced",
    { force: true },
  );
  const picked = result.importantIds
    .map((id) => list.find((word) => word.id === id)?.text)
    .filter((token): token is string => Boolean(token));
  console.log(
    JSON.stringify({
      label,
      model: result.model ?? "rules",
      source: result.source,
      latencyMs: Date.now() - started,
      picks: picked,
      fallback: result.fallbackChain,
    }),
  );
}

const english =
  "The founder made a sharp decision after the market dropped and the team still shipped the product on Friday with a clear plan for the next quarter and a promise to customers who waited";
const hinglish =
  "Humne product launch kiya aur customers ne decision liya ki yeh idea bahut strong hai aur team ne Friday ko ship kar diya with a clear plan";

await run("english", english);
await run("hinglish", hinglish);
