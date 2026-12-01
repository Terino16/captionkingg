# AGENTS.md (rules for Cursor and any coding agent)

Project: Captioner. Next.js + Remotion Lambda. Read `docs/` before changing architecture.

## Non-negotiable architecture rules

1. **Timeline JSON is the source of truth.** Never store derived pixels or frame numbers. Store times in integer milliseconds.
2. **Rendering is deterministic.** Inside `remotion/`, everything visual must derive from `useCurrentFrame()` and `useVideoConfig()`. Do NOT use CSS transitions, CSS animations, `setTimeout`, `requestAnimationFrame`, `Date.now()`, `Math.random()` (use `random(seed)` from `remotion`), or any state that changes with wall-clock time. Use `interpolate()` and `spring()`.
3. **One renderer for preview and export.** The `@remotion/player` preview and the Lambda export must render the same composition with the same props. Never fork a "preview only" version of a layer.
4. **The renderer never calls external services.** No fetching AI models, ASR, or APIs during render. Everything the renderer needs (video URLs, font files, transcript words, generated clips) is resolved into the timeline BEFORE render starts.
5. **Templates are data.** A caption style is a versioned JSON object validated by zod (`docs/TEMPLATES.md`). Adding a new template must not require code changes. Adding a new effect TYPE is a code change plus a schema version bump.
6. **Pure logic lives in `lib/` and is unit tested.** Caption grouping, word lookup, timing smoothing, and normalization must be pure functions with Vitest tests.
7. **Never proxy video bytes through Next.js routes.** Uploads go straight to S3 via presigned URLs. Downloads use presigned URLs.
8. **Provider calls go through interfaces.** ASR is behind `lib/asr/Provider` so we can swap AssemblyAI, Deepgram or others without touching callers.

## Remotion rules

- Pin ALL `remotion` and `@remotion/*` packages to the exact same version. No `^` or `~`. A mismatch breaks Lambda.
- The Lambda function name contains the Remotion version. After upgrading Remotion: redeploy the function AND the site, update env vars.
- Composition code changes require redeploying the site bundle (`npm run remotion:deploy-site`). Passing new `inputProps` (timeline data) does not.
- Use `<OffthreadVideo>` (not `<Video>`) for source footage in renders.
- Load fonts with `@remotion/google-fonts` or `@remotion/fonts` and wait with `delayRender`/`continueRender` or the font loading helpers, so the first frame never renders with a fallback font.
- Keep the composition bundle small. Do not import server-only or Node-only code into `remotion/`.

## Code style

- TypeScript strict. No `any`. Validate every external input (API bodies, webhooks, env vars, provider responses) with zod.
- Env vars are read in one file (`lib/env.ts`) with zod validation. Never read `process.env` elsewhere.
- API routes return `{ ok: true, data }` or `{ ok: false, error: { code, message } }`.
- Data lives in Convex. Schema is `convex/schema.ts`. Browser reads and writes through Convex hooks (`useQuery`, `useMutation`), server code through `fetchQuery`/`fetchMutation` with the user's token.
- Every Convex function that touches user data checks `ctx.auth.getUserIdentity()` and row ownership.
- Webhook handlers in Next.js verify the provider signature, then call Convex mutations that require `serverSecret` (compared to `INTERNAL_API_SECRET`). Never expose those mutations without it.
- Use live Convex queries for status (upload, transcription, render). Do not build polling loops for data Convex already pushes.
- Small files, named exports, no default exports except Next.js pages/layouts.
- Never log secrets, presigned URLs, or full transcripts.

## Writing style (docs, UI copy, comments)

- Never use em dashes. Use commas, periods or hyphens.

## Workflow

- Work one milestone from `docs/BUILD_PLAN.md` at a time. Do not start the next until the current "Definition of done" is met.
- Before large changes, state a short plan. After changes, run: `npm run typecheck && npm run lint && npm run test`.
- If a doc and the code disagree, stop and ask which is correct. Update the doc in the same change.
- Do not add dependencies without saying why. Prefer what is already in `package.json`.

## Things to avoid (we decided against these for the MVP)

- No ffmpeg or video transcoding service yet.
- No job queue or Redis yet. Use Convex `status` fields plus provider webhooks.
- No custom template builder UI yet. Templates are seeded JSON.
- No transitions, AI inserts, teams, or multi-track editing yet. Plans and credits are in `docs/BILLING.md`. Keep the timeline schema ready for the rest (see `docs/TIMELINE_SCHEMA.md`).

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
