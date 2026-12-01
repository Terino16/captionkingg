import {
  applyImportantIds,
  pickImportant,
  transcriptHash,
} from "../emphasis/pick";
import { segmentCjkWords, groupWords } from "./group";
import {
  CaptionTrack,
  type CaptionTrack as CaptionTrackType,
  type Word,
} from "../timeline/schema";
import type { CaptionTemplate } from "../timeline/template";

export function buildCaptionTrack(input: {
  words: readonly Word[];
  template: CaptionTemplate;
  language: string;
  direction?: "ltr" | "rtl";
  trackId?: string;
  pickImportant?: boolean;
}): CaptionTrackType {
  const words = segmentCjkWords(input.words, input.language);
  const lines = groupWords(words, input.template.layout);
  const shouldPick = input.pickImportant ?? true;
  let nextWords = words;
  let emphasis: CaptionTrackType["emphasis"];
  if (shouldPick) {
    const picked = pickImportant({ words, lines }, "balanced");
    nextWords = applyImportantIds(words, picked.importantIds, { preserveUser: true });
    emphasis = {
      source: "rules",
      hash: transcriptHash(nextWords),
      at: 0,
      amount: "balanced",
    };
  }
  return CaptionTrack.parse({
    id: input.trackId ?? "captions",
    type: "captions",
    templateId: input.template.id,
    templateVersion: input.template.version,
    templateOverrides: {},
    words: nextWords,
    lines,
    language: input.language,
    direction: input.direction ?? "ltr",
    emphasis,
  });
}
