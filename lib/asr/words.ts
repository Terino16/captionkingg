import type { ProviderWord } from "@/lib/captions/normalize";

export type AssemblyWord = {
  text: string;
  start: number;
  end: number;
  confidence?: number;
};

export function mapAssemblyWords(words: readonly AssemblyWord[]): ProviderWord[] {
  return words.map((word) => ({
    text: word.text,
    startMs: word.start,
    endMs: word.end,
    ...(word.confidence === undefined ? {} : { confidence: word.confidence }),
  }));
}
