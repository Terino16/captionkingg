# Build Plan

Work one milestone at a time in Cursor. Commit after each. Each milestone has a Definition of Done (DoD) and a starter prompt. Paste the prompt into Cursor chat (Agent mode) with `AGENTS.md` and the referenced docs in context (use @ to attach them).

Rough effort for one developer using Cursor: 3 to 5 weeks.

---

## M0 - Scaffold (0.5 day)

DoD: app runs, env validated, Convex connected (`npx convex dev` running, Clerk JWT working), Remotion packages pinned, CI scripts work.

Prompt:
> Read AGENTS.md and README.md. Scaffold a Next.js App Router TypeScript project with Tailwind, shadcn/ui, Clerk auth, Convex (with the Clerk integration), Vitest, ESLint. Add `lib/env.ts` validating env vars with zod using `docs/MANUAL_SETUP.md` section "Environment variables". Create the folder layout from README. Install Remotion packages with `--save-exact` per `docs/REMOTION_LAMBDA.md`. Create `convex/schema.ts` from `docs/DATA_MODEL.md`, `convex/auth.config.ts` for Clerk, and a `ConvexClientProvider` wired with Clerk. Do not add Drizzle or any SQL. Add scripts: dev, build, typecheck, lint, test, and the remotion scripts. Do not build features yet.

## M1 - Composition runs locally (2 to 3 days)

DoD: `npm run remotion:studio` shows a hard-coded timeline from `fixtures/timeline.json` with captions in 3 templates. `remotion render` produces an mp4 that matches the studio.

Prompt:
> Read `docs/TIMELINE_SCHEMA.md`, `docs/TEMPLATES.md`, `docs/CAPTION_SYNC.md` section 4. Implement `lib/timeline/schema.ts` and `template.ts` (zod). Implement the Remotion project under `remotion/`: `Root.tsx` with composition `CaptionedVideo` using `calculateMetadata`, `VideoLayer` (OffthreadVideo), and `CaptionLayer` implementing stroke, shadows, glow, solid fill, active word color/scale, pop and fade animations with `spring`/`interpolate`. Create seed templates 1 to 3 from TEMPLATES.md. Add `fixtures/timeline.json` with a local sample video and 30 words. Follow the determinism rules in AGENTS.md strictly.

## M2 - Pure caption logic with tests (1 to 2 days)

DoD: `npm run test` passes with tests for grouping, active word lookup, gap filling, edit operations.

Prompt:
> Implement `lib/captions/group.ts`, `active.ts`, `edit.ts` exactly per `docs/CAPTION_SYNC.md` sections 3 to 5. They must be pure functions with no imports from React or Remotion. Write Vitest tests covering every rule in the doc, including: before first word, after last word, equal timestamps, long pauses, sentence endings, merge of tiny lines, insert/delete/split/merge word timing. Then wire `CaptionLayer` to use them.

## M3 - Player preview inside Next.js (1 day)

DoD: a `/dev/preview` page shows the same composition via `@remotion/player` with the fixture timeline, and scrubbing keeps captions in sync.

Prompt:
> Add a client component `components/editor/PreviewPlayer.tsx` using `@remotion/player` with the `CaptionedVideo` composition and `timeline` + `template` props. Use `calculateMetadata`-equivalent values for duration/fps/size (derive from the timeline in one shared helper used by both Root and Player). Add `/dev/preview` page loading `fixtures/timeline.json`. Make sure fonts are loaded identically to the Remotion bundle.

## M4 - Upload to S3 (1 to 2 days)

DoD: signed-in user uploads a video from the browser straight to S3 with progress, a `projects` row is created and moves to `uploaded`. Limits enforced (200 MB, mp4/mov).

Prompt:
> Implement `POST /api/projects` (creates project, returns presigned PUT URL for `u/{userId}/{projectId}/orig.{ext}`) and `POST /api/projects/:id/confirm-upload` (HEAD the object, check size and content type, set status `uploaded`). Client uploads with XHR to show progress. Use AWS SDK v3 in `lib/aws/s3.ts`. Enforce ownership checks. Document the S3 CORS config it requires in `docs/MANUAL_SETUP.md` if it differs.

## M5 - Transcription (2 days)

DoD: after upload, ASR runs automatically, the webhook stores words, and the project becomes `ready` with a generated timeline and default template. Language auto-detect works. Failures show a retry button.

Prompt:
> Implement `lib/asr/Provider.ts` (interface: `start(audioUrl, opts) -> jobId`, `parseWebhook(req) -> result`), and `lib/asr/assemblyai.ts` using the official `assemblyai` SDK with model `universal-2` and webhook callback. Read the current AssemblyAI docs for parameter names. Implement `POST /api/webhooks/assemblyai` (verify auth header, idempotent, then call the Convex mutation with `serverSecret`), `lib/asr/normalize.ts` per `docs/CAPTION_SYNC.md` section 1, then build the initial `Timeline` using `group()` and the default template. Save raw response separately. Log seconds transcribed for cost tracking.

## M6 - Editor UI (3 to 4 days)

DoD: user can pick a template, edit words, change color/size/position overrides, see live preview, changes autosave.

Prompt:
> Build `/projects/[id]` editor: left side `PreviewPlayer`, right side tabs: Templates (grid of seeded templates, applying one updates `templateId`), Text (editable list of caption lines with words, low-confidence words highlighted, edit rules from `docs/CAPTION_SYNC.md` section 5), Style (overrides: font size, y position, primary color, active color). Autosave timeline via debounced `PATCH /api/projects/:id/timeline` validated with zod. Keep undo/redo for text edits in memory.

## M6b - Caption timeline and on-canvas editing (2 to 3 days)

DoD: user can see caption lines on a timeline under the preview, drag the caption up and down on the video, resize text with a control, fix spelling inline, and nudge caption timing. All changes autosave and show in the preview instantly.

Prompt:
> Add a caption timeline strip under `PreviewPlayer`: one block per caption line positioned by startMs and endMs, with the playhead synced to the Player. Clicking a block seeks the Player to it and selects the line. Selected line shows its words for inline spelling correction (use the edit rules in `lib/captions/edit.ts`, timings stay). Add direct manipulation on the video: drag the caption block vertically to change `yPct` and use a slider for font size, stored as `templateOverrides` (applies to the whole track, with an option to apply to the selected line only if the schema allows it). Add start and end handles on each timeline block to adjust line timing within word boundaries, with a minimum line length. Add keyboard shortcuts: space to play, left and right to step a frame, Enter to edit the selected line. All edits go through one reducer so undo and redo work, and autosave uses the same debounced PATCH as M6. Do not change rendering code: the Player and Lambda must keep rendering from the same timeline JSON.

## M7 - Export with Remotion Lambda (2 to 3 days)

DoD: Export button renders on Lambda, progress bar updates, download works, render duration and cost stored.

Prerequisite: Lambda function and site deployed (`docs/MANUAL_SETUP.md`).

Prompt:
> Implement `lib/aws/remotion.ts` and routes: `POST /api/projects/:id/render` (checks limits, presigns source URL valid 2 hours, calls `renderMediaOnLambda` per `docs/REMOTION_LAMBDA.md`, stores renderId/bucket), `GET /api/renders/:id` (polls `getRenderProgress` as a fallback and updates the Convex render row), `POST /api/webhooks/remotion` using `appRouterWebhook` that updates the Convex row with `serverSecret`. The UI reads render status with a Convex `useQuery`. Add the Export UI with progress and a download button using a presigned URL. Record render time and cost fields. Handle failure with a visible error and retry.

## M8 - Hardening and test pack (3 to 4 days)

DoD: 20-reel test pack passes quality bars in `docs/PRD_MVP.md`.

Tasks:
- Run the test pack (English, Hindi, Hinglish, noisy, fast speech). Record sync error, ASR accuracy, render time and cost per reel in a spreadsheet.
- Compare Lambda output vs preview for each template (fonts, glow, stroke).
- Tune `framesPerLambda`, function memory and disk based on measurements.
- Add S3 lifecycle rules, rate limits, per-user limits, error pages, empty states.
- Add basic analytics events and a cost dashboard query.
- Security pass: ownership checks on every route, webhook verification, no secret logging.

## After the MVP (do not start before M8 is done)

Phase 2 candidates, in rough order:
1. Constant-frame-rate 720p proxy for preview speed and VFR safety.
2. Transitions (`TransitionLayer`, shader or CSS-based, frame-driven) and multi-clip trimming.
3. AI-generated inserts as an async job that writes a finished clip into the timeline.
4. Template builder UI, more effects, user fonts.
5. Client-side export (WebCodecs) for cost reduction.
6. Queue and priority tiers, billing, CloudFront or R2 for downloads.
