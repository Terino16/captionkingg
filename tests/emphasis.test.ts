import { describe, expect, it, vi } from "vitest";
import { APICallError } from "ai";
import { resetEmphasisBreaker, runEmphasis } from "@/lib/emphasis/chain";
import {
  applyImportantIds,
  importantCap,
  pickImportant,
} from "@/lib/emphasis/pick";
import type { CaptionTrack, Word } from "@/lib/timeline/schema";
import { DEFAULT_EMPHASIS_CHAIN, type EmphasisModel } from "@/lib/emphasis/models";

const chain: EmphasisModel[] = [...DEFAULT_EMPHASIS_CHAIN];

function words(texts: string[]): Word[] {
  return texts.map((text, index) => ({
    id: `w_${index}`,
    text,
    startMs: index * 200,
    endMs: index * 200 + 180,
    edited: false,
  }));
}

function track(texts: string[]): Pick<CaptionTrack, "words" | "lines" | "emphasis"> {
  const list = words(texts);
  return {
    words: list,
    lines: [{ id: "line", wordIds: list.map((word) => word.id), startMs: 0, endMs: 2000 }],
  };
}

function clock() {
  let now = 0;
  return {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("emphasis chain", () => {
  it("uses model 1 when it returns valid ids", async () => {
    resetEmphasisBreaker();
    const logs: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((message) => {
      logs.push(String(message));
    });
    const sample = track(["the", "decision", "to", "leave"]);
    const result = await runEmphasis(sample, "balanced", { force: true }, {
      chain,
      keys: { anthropic: "test-key", openai: "test-key" },
      clock: clock(),
      generate: vi.fn().mockResolvedValue({ object: { importantIds: ["w_1"] } }),
    });
    expect(result.source).toBe("ai");
    expect(result.model).toBe("claude-haiku-5-5");
    expect(result.importantIds).toEqual(["w_1"]);
    expect(logs.join(" ")).not.toContain("decision");
    spy.mockRestore();
  });

  it("falls through to model 2 when model 1 fails", async () => {
    resetEmphasisBreaker();
    const generate = vi
      .fn()
      .mockRejectedValueOnce(new APICallError({ message: "down", url: "https://example.test", requestBodyValues: {}, statusCode: 500 }))
      .mockRejectedValueOnce(new APICallError({ message: "down", url: "https://example.test", requestBodyValues: {}, statusCode: 500 }))
      .mockResolvedValueOnce({ object: { importantIds: ["w_1"] } });
    const result = await runEmphasis(track(["the", "decision"]), "balanced", { force: true }, {
      chain,
      keys: { anthropic: "a", openai: "b" },
      clock: clock(),
      generate,
    });
    expect(result.model).toBe("gpt-6-luna");
    expect(result.fallbackChain[0]?.reason).toBe("unavailable");
  });

  it("uses the rules engine when both models fail", async () => {
    resetEmphasisBreaker();
    const generate = vi.fn().mockRejectedValue(
      new APICallError({ message: "down", url: "https://example.test", requestBodyValues: {}, statusCode: 500 }),
    );
    const result = await runEmphasis(track(["Go", "now"]), "heavy", { force: true }, {
      chain,
      keys: { anthropic: "a", openai: "b" },
      clock: clock(),
      generate,
    });
    expect(result.source).toBe("rules");
    expect(result.importantIds.length).toBeGreaterThan(0);
  });

  it("moves to the next model when ids are invalid", async () => {
    resetEmphasisBreaker();
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ object: { importantIds: ["missing"] } })
      .mockResolvedValueOnce({ object: { importantIds: ["w_1"] } });
    const result = await runEmphasis(track(["the", "decision"]), "balanced", { force: true }, {
      chain,
      keys: { anthropic: "a", openai: "b" },
      clock: clock(),
      generate,
    });
    expect(result.model).toBe("gpt-6-luna");
    expect(result.fallbackChain[0]?.reason).toBe("invalid picks");
  });

  it("skips a provider whose key is missing", async () => {
    resetEmphasisBreaker();
    const generate = vi.fn().mockResolvedValue({ object: { importantIds: ["w_1"] } });
    const result = await runEmphasis(track(["the", "decision"]), "balanced", { force: true }, {
      chain,
      keys: { anthropic: null, openai: "b" },
      clock: clock(),
      generate,
    });
    expect(result.model).toBe("gpt-6-luna");
    expect(result.fallbackChain[0]?.reason).toBe("missing key");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("opens the breaker after three failures", async () => {
    resetEmphasisBreaker();
    const generate = vi.fn().mockRejectedValue(
      new APICallError({ message: "down", url: "https://example.test", requestBodyValues: {}, statusCode: 503 }),
    );
    const time = clock();
    const deps = {
      chain: [{ provider: "anthropic" as const, model: "claude-haiku-5-5" }],
      keys: { anthropic: "a", openai: null },
      clock: time,
      generate,
    };
    await runEmphasis(track(["Hello", "world"]), "balanced", { force: true }, deps);
    await runEmphasis(track(["Hello", "world"]), "balanced", { force: true }, deps);
    await runEmphasis(track(["Hello", "world"]), "balanced", { force: true }, deps);
    const calls = generate.mock.calls.length;
    await runEmphasis(track(["Hello", "world"]), "balanced", { force: true }, deps);
    expect(generate.mock.calls.length).toBe(calls);
  });

  it("gives a short caption at least one important word", () => {
    expect(importantCap("light", 1)).toBe(1);
    const picked = pickImportant(track(["Hi", "there", "friend"]), "light");
    expect(picked.importantIds.length).toBeGreaterThan(0);
  });

  it("runs the emphasis smoke transcripts against a mocked model", async () => {
    resetEmphasisBreaker();
    expect(DEFAULT_EMPHASIS_CHAIN[1]?.model).toBe("gpt-6-luna");
    const samples = [
      "The founder made a sharp decision after the market dropped and the team still shipped the product on Friday with a clear plan for the next quarter and a promise to customers who waited",
      "Humne product launch kiya aur customers ne decision liya ki yeh idea bahut strong hai aur team ne Friday ko ship kar diya with a clear plan",
    ];
    const generate = vi.fn().mockImplementation(async (options: { prompt?: string }) => {
      const line = options.prompt?.split("\n").find((row) => row.includes(" decision"));
      const id = line?.split(/\s+/)[1];
      return { object: { importantIds: id ? [id] : [] } };
    });
    for (const text of samples) {
      const result = await runEmphasis(track(text.split(/\s+/)), "balanced", { force: true }, {
        chain,
        keys: { anthropic: "test-key", openai: "test-key" },
        clock: clock(),
        generate,
      });
      expect(result.source).toBe("ai");
      expect(result.model).toBe("claude-haiku-5-5");
      const index = Number(result.importantIds[0]?.replace("w_", ""));
      expect(text.split(/\s+/)[index]).toBe("decision");
    }
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("keeps user flags when re-picked", () => {
    const list = words(["the", "decision", "awaits"]);
    list[0] = { ...list[0]!, important: true, importantBy: "user" };
    const next = applyImportantIds(list, ["w_1"], { preserveUser: true });
    expect(next[0]?.important).toBe(true);
    expect(next[0]?.importantBy).toBe("user");
    expect(next[1]?.important).toBe(true);
    expect(next[1]?.importantBy).toBe("auto");
  });
});
