export type EmphasisProvider = "anthropic" | "openai";

export type EmphasisModel = {
  provider: EmphasisProvider;
  model: string;
};

export const DEFAULT_EMPHASIS_CHAIN: readonly EmphasisModel[] = [
  { provider: "anthropic", model: "claude-haiku-5-5" },
  // gpt-5-nano shuts down Dec 11, 2026. OpenAI lists gpt-6-luna as the replacement.
  { provider: "openai", model: "gpt-6-luna" },
];

export function parseEmphasisModelChain(raw: string | null | undefined): EmphasisModel[] {
  const trimmed = raw?.trim() ?? "";
  if (trimmed.length === 0) {
    return [...DEFAULT_EMPHASIS_CHAIN];
  }
  const parsed: EmphasisModel[] = [];
  for (const part of trimmed.split(",")) {
    const [provider, model] = part.split(":").map((item) => item.trim());
    if ((provider === "anthropic" || provider === "openai") && model && model.length > 0) {
      parsed.push({ provider, model });
    }
  }
  return parsed.length > 0 ? parsed : [...DEFAULT_EMPHASIS_CHAIN];
}
