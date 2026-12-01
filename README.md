# Captioner (working name)

Web app where creators upload a reel, get accurate multilingual captions with styled templates (font, glow, shadow, animation), edit them, and export a captioned video.

This repo is built with Next.js (App Router, TypeScript) and renders exports with Remotion Lambda on AWS.

## Read these in order

1. `docs/MANUAL_SETUP.md` - things only you can do (accounts, AWS, keys). Do this first.
2. `docs/PRD_MVP.md` - what the MVP is and is not.
3. `docs/ARCHITECTURE.md` - how the pieces fit, and why.
4. `docs/TIMELINE_SCHEMA.md` - the project data model. This is the most important contract.
5. `docs/TEMPLATES.md` - caption template JSON.
6. `docs/CAPTION_SYNC.md` - how words stay in sync with speech.
7. `docs/REMOTION_LAMBDA.md` - render pipeline details and gotchas.
8. `docs/DATA_MODEL.md` - Convex tables and access rules.
9. `docs/BUILD_PLAN.md` - ordered milestones with a Cursor prompt for each.
10. `AGENTS.md` - rules Cursor must follow. Keep it in the repo root.

## Core idea in one paragraph

Every project is a **timeline JSON**. A frame of output is a pure function of that JSON and the frame number: `render(timeline, frame)`. The browser preview (`@remotion/player`) and the server export (Remotion Lambda) run the same React composition, so preview and export match. New features (transitions, AI-generated inserts, more effects) are new clip types and layers in the timeline, not a new renderer.

## Stack

| Concern | Choice |
|---|---|
| Web app | Next.js (App Router), TypeScript, Tailwind, shadcn/ui |
| Auth | Clerk |
| Backend and database | Convex (documents, live queries, mutations), Clerk JWT auth |
| Storage | AWS S3, same region as the Lambda render function |
| Preview | `@remotion/player` inside a Next.js client component |
| Export | Remotion Lambda (chunked, parallel) |
| Transcription | AssemblyAI, model `universal-2` (default), test `universal-3-5-pro` for code-switched speech |
| Tests | Vitest for logic, `remotion still` for visual checks |

## Repo layout (target)

```
/
  AGENTS.md
  docs/
  convex/                 schema, queries, mutations, auth config (backend)
  app/                    Next.js routes and API handlers
  components/             UI components (editor, template picker)
  lib/
    timeline/             zod schemas, types, helpers
    captions/             grouping, sync, normalization (pure, tested)
    asr/                  provider interface + assemblyai adapter
    aws/                  s3 + remotion lambda clients
  remotion/               Remotion project (bundled and deployed to S3)
    index.ts
    Root.tsx
    compositions/
    layers/               VideoLayer, CaptionLayer, (later) TransitionLayer
    effects/
  tests/
```
# captionkingg
