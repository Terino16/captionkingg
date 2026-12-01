# Caption Sync

Goal: the right word is on screen when it is spoken, in preview and in the exported video.

## 1. Data from ASR

Request word-level results. Each word: `text`, `start` ms, `end` ms, `confidence`. Convert to our `Word` type (`lib/asr/normalize.ts`):

- Round to integer ms. Drop words with `end <= start` or negative values (fix by setting `end = start + 80`).
- Keep punctuation attached to the previous word's `text` for display, but never let it change timing.
- Assign stable ids (`w_<index>` is fine, regenerate only on re-transcribe).
- Store the raw provider response in a separate column for debugging. Do not use it at render time.

Models: AssemblyAI `universal-2` by default (broad language coverage). Test `universal-3-5-pro` on Hinglish and mixed-language reels, and confirm its language list before relying on it. Verify current parameter names in the AssemblyAI docs (model selection and webhook options have changed between API versions).

Current submit parameters, checked against the pre-recorded transcript API: `speech_models: ["universal-2"]`, `language_detection: true` unless a `language_code` is set, and, in production, `webhook_url` with `webhook_auth_header_name` and `webhook_auth_header_value`. Word timestamps come back on each word as `start` and `end` milliseconds. There is no separate request flag for them. The webhook body is only `transcript_id` and `status`. The full transcript is loaded with `GET /v2/transcript/{id}`.

## 2. Media timing gotchas (the usual cause of drift)

- Phone videos can be variable frame rate and can have an audio start offset. ASR times are relative to audio, the renderer seeks video by time. Using time (ms), not frame counts, avoids most problems.
- If tests show a constant offset on some files, record it per project as `audioOffsetMs` and apply it when building words. Do not guess, measure it on the test pack.
- Phase 2: transcode to a constant-frame-rate proxy before ASR and before render.

## 3. Grouping words into lines (`lib/captions/group.ts`, pure and tested)

Inputs: `Word[]`, template layout (`maxWordsPerLine`, `maxCharsPerLine`, `maxLines`).

Start a new line when ANY is true:

- Pause between words is greater than **350 ms**.
- Previous word ends a sentence (`.`, `?`, `!`, `।`, `。`) and the line already has at least 1 word.
- Adding the word would exceed `maxWordsPerLine` or `maxCharsPerLine`.
- Line duration would exceed **2500 ms**.

Then post-process:

- Merge a 1-word line shorter than **250 ms** into the neighbor if limits allow.
- Never split inside a word. For Chinese and Japanese use `Intl.Segmenter` to split into word-like tokens first.
- Line `startMs` = first word start, `endMs` = last word end.

## 4. Display timing (applied at render, not stored)

For a line, visible window = `[startMs - leadMs, endMs + holdMs]`.

- `leadMs = 60` (captions slightly early feel better synced).
- `holdMs = min(250, gapToNextLineMs)` so a caption does not vanish abruptly but never overlaps the next line.
- Clamp so lines never overlap. If they would, shorten the earlier line's `holdMs`.

Active word at time `t`: the word with `startMs - leadMs <= t < nextWord.startMs - leadMs` (fill gaps between words, no flicker). The last word stays active until the line ends. Use binary search (`lib/captions/active.ts`).

In Remotion: `const t = (frame / fps) * 1000` (add the sequence offset if used).

## 5. Editing rules (words keep their timings)

| User action | Result |
|---|---|
| Change text of a word | Update `text`, set `edited: true`, timing unchanged |
| Delete a word | Remove it, neighbors unchanged. If this leaves an empty line, remove the line |
| Insert a word between A and B | New word gets timing split evenly inside the gap `[A.end, B.start]`, or share A's duration if no gap |
| Split one word into two | Divide its duration proportionally to character count |
| Merge two words | New start = first start, new end = second end |
| Re-transcribe | Replaces words, keeps template and overrides, warns about losing edits |

After any edit, re-run `group()` only on the affected region to keep line ids stable.

## 6. Preview sync in the browser

`@remotion/player` drives frames itself, so preview uses the same `frame -> time -> active word` path as the export. Do not build a separate caption timer with `setInterval` or `video.currentTime` polling.

## 7. Accuracy checks (build into tests)

- Unit tests: grouping rules, gap filling, active-word lookup edge cases (before first word, after last, gaps, equal timestamps).
- Visual test: `npx remotion still` at several timestamps of a known fixture, compare to stored PNGs.
- Test pack: 20 real reels. For 5 of them, hand-mark 10 word start times and report mean and max error against ASR. Target mean under 60 ms, max under 120 ms. If a language misses the target, add an optional forced-alignment step (WhisperX) for that language only.

## 8. Low-confidence words

Words with `confidence < 0.6` are highlighted in the editor text view so the user fixes likely mistakes first. This is UI only, it never changes the rendered video.
