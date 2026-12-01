# MVP Product Requirements

## Goal

A creator can go from raw reel to a downloaded captioned reel in under 3 minutes, in any language AssemblyAI supports, with styled captions that are correctly synced.

## User flow

1. Sign in.
2. Upload a video (drag and drop). Show upload progress.
3. App starts transcription automatically. Show status.
4. Editor opens: video preview with captions over it.
5. User picks a template (5 to 8 built in), edits caption text, toggles per-template options (color, position, size).
6. User clicks Export. Progress bar. Download link when ready.
7. Dashboard lists past projects and exports.

## In scope

- Auth (Clerk), dashboard, projects list.
- Upload up to **200 MB and 90 seconds**, vertical or horizontal, mp4 or mov (H.264/HEVC).
- Auto language detection plus manual language override.
- Transcript with word-level timestamps, stored as JSON.
- Caption grouping into short lines (reel style, 1 to 4 words), see `CAPTION_SYNC.md`.
- 5 to 8 seeded templates covering: bold with stroke, glow, shadow, boxed highlight, active-word highlight (karaoke), pop-in animation, minimal.
- Text editing of captions (words keep their timings).
- Live preview in the browser using the same composition as export.
- Export 1080p H.264 mp4 via Remotion Lambda, with progress and download.
- Basic usage logging: seconds transcribed, render duration, estimated cost per render.

## Out of scope for the MVP (design for them, do not build them)

- Transitions between clips.
- AI-generated inserts or b-roll.
- Multi-clip timeline editing, trimming UI, audio tracks.
- Custom template builder UI, user-uploaded fonts.
- Translation of captions into other languages.
- Teams, sharing, public API. Plans and credits are in `docs/BILLING.md`. Checkout waits on Dodo.
- Mobile app.
- Client-side (WebCodecs) export.

## Quality bars

- **Sync:** captions appear within 100 ms of the spoken word on the 20-reel test pack (see `MANUAL_SETUP.md`).
- **Preview vs export:** no visible difference in font, position, effect, or timing between preview and exported video.
- **Languages:** English, Hindi and Hinglish tested on real reels before launch. Devanagari text must render with the correct font.
- **Speed:** a 60 second reel exports in under 90 seconds after the user clicks Export (target; measure and report).
- **Failure handling:** every async step (upload, ASR, render) has a visible failed state and a retry button.

## Limits (enforced server side)

- Max size 200 MB. Duration, daily exports, and concurrent renders follow the plan in `docs/BILLING.md` (Free 60s, Creator 90s, Pro 120s). Max 10 projects per day stays a global cap.
- Reject files that cannot be probed or exceed 1080x1920.

## Success metrics to track from day one

- Upload to first preview time.
- Export time (p50, p95).
- Render cost per export.
- ASR cost per project.
- Caption edit rate (share of projects where the user edited text), a proxy for transcript quality.
