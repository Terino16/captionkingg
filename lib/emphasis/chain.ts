import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { APICallError, generateObject } from "ai";
import { z } from "zod";
import {
  getAnthropicApiKey,
  getEmphasisModelChain,
  getOpenAiApiKey,
} from "@/lib/env";
import type { CaptionTrack, Word } from "@/lib/timeline/schema";
import {
  importantCap,
  isFiller,
  pickImportant,
  transcriptHash,
  validateImportantIds,
  type EmphasisAmount,
} from "./pick";
import type { EmphasisModel } from "./models";

const responseSchema = z.object({
  importantIds: z.array(z.string()),
});

const ATTEMPT_TIMEOUT_MS = 8_000;
const RETRY_BACKOFF_MS = 400;
const BREAKER_WINDOW_MS = 5 * 60 * 1000;
const BREAKER_OPEN_MS = 5 * 60 * 1000;
const BREAKER_LIMIT = 3;

type FailureLog = number[];

const failures = new Map<string, FailureLog>();
const openUntil = new Map<string, number>();

export type FallbackHop = { model: string; reason: string };

export type EmphasisRun = {
  importantIds: string[];
  source: "ai" | "rules";
  provider?: string;
  model?: string;
  hash: string;
  amount: EmphasisAmount;
  fallbackChain: FallbackHop[];
  cached: boolean;
};

export type ChainClock = {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

type GenerateFn = typeof generateObject;

export type ChainDependencies = {
  chain?: readonly EmphasisModel[];
  keys?: { anthropic: string | null; openai: string | null };
  generate?: GenerateFn;
  clock?: ChainClock;
};

const defaultClock: ChainClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function resetEmphasisBreaker(): void {
  failures.clear();
  openUntil.clear();
}

export function logEmphasisAttempt(entry: {
  provider: string;
  model: string;
  status: string;
  latencyMs: number;
}): void {
  console.info(
    JSON.stringify({
      scope: "emphasis",
      provider: entry.provider,
      model: entry.model,
      status: entry.status,
      latencyMs: entry.latencyMs,
    }),
  );
}

function breakerKey(spec: EmphasisModel): string {
  return `${spec.provider}:${spec.model}`;
}

function breakerOpen(spec: EmphasisModel, now: number): boolean {
  return (openUntil.get(breakerKey(spec)) ?? 0) > now;
}

function recordFailure(spec: EmphasisModel, now: number): void {
  const key = breakerKey(spec);
  const recent = (failures.get(key) ?? []).filter((at) => now - at < BREAKER_WINDOW_MS);
  recent.push(now);
  failures.set(key, recent);
  if (recent.length >= BREAKER_LIMIT) {
    openUntil.set(key, now + BREAKER_OPEN_MS);
  }
}

function statusOf(error: unknown): number | undefined {
  if (APICallError.isInstance(error)) {
    return error.statusCode;
  }
  return undefined;
}

function isRetryable(error: unknown): boolean {
  const status = statusOf(error);
  return status === 429 || (status !== undefined && status >= 500);
}

function failureReason(error: unknown): { status: string; reason: string } {
  if (error instanceof Error && error.name === "TimeoutError") {
    return { status: "timeout", reason: "timeout" };
  }
  const status = statusOf(error);
  if (status === 429) {
    return { status: "http_429", reason: "rate limit" };
  }
  if (status !== undefined && status >= 500) {
    return { status: `http_${status}`, reason: "unavailable" };
  }
  return { status: "error", reason: "unavailable" };
}

function promptFor(words: readonly Word[], cap: number): string {
  const lines = words.map((word, index) => `${index + 1}. ${word.id} ${word.text}`);
  return [
    "Choose the important caption word ids.",
    'Return only JSON {"importantIds":["id"]}.',
    `Use at most ${cap} ids.`,
    "Skip filler words.",
    "Copy ids exactly from the list.",
    "",
    ...lines,
  ].join("\n");
}

function nonFillerCount(words: readonly Word[]): number {
  return words.filter((word) => !isFiller(word.text)).length;
}

async function callModel(
  spec: EmphasisModel,
  key: string,
  words: readonly Word[],
  cap: number,
  generate: GenerateFn,
): Promise<string[]> {
  const model =
    spec.provider === "anthropic"
      ? createAnthropic({ apiKey: key })(spec.model)
      : createOpenAI({ apiKey: key })(spec.model);
  const result = await generate({
    model,
    schema: responseSchema,
    system: "You mark important words in a caption transcript. Return JSON only.",
    prompt: promptFor(words, cap),
    abortSignal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    maxRetries: 0,
  });
  return result.object.importantIds;
}

export async function runEmphasis(
  track: Pick<CaptionTrack, "words" | "lines" | "emphasis">,
  amount: EmphasisAmount,
  options: { force: boolean },
  dependencies: ChainDependencies = {},
): Promise<EmphasisRun> {
  const hash = transcriptHash(track.words);
  if (
    !options.force &&
    track.emphasis &&
    track.emphasis.hash === hash &&
    track.emphasis.amount === amount
  ) {
    return {
      importantIds: track.words.filter((word) => word.important).map((word) => word.id),
      source: track.emphasis.source,
      provider: track.emphasis.provider,
      model: track.emphasis.model,
      hash,
      amount,
      fallbackChain: track.emphasis.fallbackChain ?? [],
      cached: true,
    };
  }

  const clock = dependencies.clock ?? defaultClock;
  const generate = dependencies.generate ?? generateObject;
  const chain = dependencies.chain ?? getEmphasisModelChain();
  const keys = dependencies.keys ?? {
    anthropic: getAnthropicApiKey(),
    openai: getOpenAiApiKey(),
  };
  const cap = importantCap(amount, nonFillerCount(track.words));
  const fallbackChain: FallbackHop[] = [];

  if (cap === 0) {
    return {
      importantIds: [],
      source: "rules",
      hash,
      amount,
      fallbackChain,
      cached: false,
    };
  }

  for (const spec of chain) {
    const key = keys[spec.provider];
    if (!key) {
      fallbackChain.push({ model: spec.model, reason: "missing key" });
      continue;
    }
    if (breakerOpen(spec, clock.now())) {
      fallbackChain.push({ model: spec.model, reason: "unavailable" });
      continue;
    }

    const started = clock.now();
    try {
      let ids: string[];
      try {
        ids = await callModel(spec, key, track.words, cap, generate);
      } catch (error) {
        if (!isRetryable(error)) {
          throw error;
        }
        await clock.sleep(RETRY_BACKOFF_MS);
        ids = await callModel(spec, key, track.words, cap, generate);
      }
      const validated = validateImportantIds(ids, track.words, cap);
      if (!validated.ok) {
        recordFailure(spec, clock.now());
        logEmphasisAttempt({
          provider: spec.provider,
          model: spec.model,
          status: "invalid",
          latencyMs: clock.now() - started,
        });
        fallbackChain.push({ model: spec.model, reason: "invalid picks" });
        continue;
      }
      logEmphasisAttempt({
        provider: spec.provider,
        model: spec.model,
        status: "ok",
        latencyMs: clock.now() - started,
      });
      return {
        importantIds: validated.ids,
        source: "ai",
        provider: spec.provider,
        model: spec.model,
        hash,
        amount,
        fallbackChain,
        cached: false,
      };
    } catch (error) {
      const failure = failureReason(error);
      recordFailure(spec, clock.now());
      logEmphasisAttempt({
        provider: spec.provider,
        model: spec.model,
        status: failure.status,
        latencyMs: clock.now() - started,
      });
      fallbackChain.push({ model: spec.model, reason: failure.reason });
    }
  }

  const rules = pickImportant(track, amount);
  return {
    importantIds: rules.importantIds,
    source: "rules",
    hash,
    amount,
    fallbackChain,
    cached: false,
  };
}
