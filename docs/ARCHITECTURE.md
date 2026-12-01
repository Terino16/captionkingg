# Architecture

## Pipeline

```
Browser                Next.js API             AWS / providers
-------                -----------             ---------------
1 request upload  ---> create project row
                  <--- presigned S3 PUT url
2 PUT video ------------------------------->   S3 (uploads bucket)
3 confirm upload  ---> verify object, create
                       presigned GET url
                  ---> start ASR job -------->  AssemblyAI (audio_url = presigned GET)
                                                  |
4                 <--- webhook: transcript ------/
                       normalize words, group
                       lines, build timeline,
                       save to Convex
5 editor loads timeline JSON
  @remotion/player renders preview (same composition as export)
6 edit text / pick template -> PATCH timeline (autosave)
7 click Export    ---> renderMediaOnLambda ---> Remotion Lambda (N chunk workers + stitch)
                       save renderId, bucket
8 live progress  <---  Convex live query   <--- webhook updates the render row (fallback: poll getRenderProgress)
9 download       <---  presigned GET url   <--- S3 (Remotion render bucket)
```

## Components

| Component | Responsibility |
|---|---|
| Next.js app | UI, auth, API routes, webhooks. Stateless. |
| Convex | projects, transcripts, renders, templates. Live queries push status to the UI. Validates Clerk JWTs. |
| S3 uploads bucket | original videos. Lifecycle: delete after 30 days. |
| S3 Remotion bucket | created by Remotion: site bundle, render chunks, outputs. |
| AssemblyAI | ASR with word timestamps. Async, webhook callback. |
| Anthropic API (optional) | Automatic caption emphasis (`POST /api/projects/[id]/auto-emphasis`). Receives numbered transcript pages (word IDs and text) when `ANTHROPIC_API_KEY` is configured, and falls back to the local heuristic picker on error or when unset. |
| Remotion Lambda | chunked parallel rendering. |
| Remotion site bundle | the React composition, hosted on S3, referenced by `serveUrl`. |

## Why these choices

- **Single AWS region for S3 and Lambda.** Lambda workers read the source video from S3. Same region means fast reads and no cross-region transfer charges. Pick the region once (see `MANUAL_SETUP.md`).
- **No queue yet.** Remotion Lambda is already asynchronous (you get a `renderId` back and poll or receive a webhook). AssemblyAI is also async with webhooks. A Convex `status` field per step is enough for the MVP, and live queries push changes to the UI. Add SQS or BullMQ only when you need rate shaping or priority tiers.
- **No ffmpeg service yet.** AssemblyAI accepts a media URL and extracts audio itself. Remotion's `<OffthreadVideo>` decodes the source during render. Known risk: variable frame rate phone videos. Mitigation is in the backlog (`BUILD_PLAN.md`, Phase 2: constant-frame-rate proxy).
- **Preview uses the original video via presigned URL.** Fine at 200 MB and 90 s. Phase 2 adds a 720p proxy for speed.
- **Timeline JSON as a Convex document field.** One document per project, versioned with `schemaVersion`, validated with zod on write. Easy to send as `inputProps` to Lambda. Mind Convex document limits (see `DATA_MODEL.md`).
- **Backend split.** Convex stores data and enforces auth. Next.js route handlers do the external work (S3 presigning, AssemblyAI, Remotion) and receive provider webhooks, then write results to Convex with a shared-secret mutation. Keeping AWS and provider secrets in Next.js env avoids duplicating them in Convex.

## Status model

Project: `created -> uploaded -> transcribing -> ready | failed`

Confirm-upload presigns a 2 hour GET URL and submits an AssemblyAI job, then sets `transcribing` and stores the provider job id on the project. Production passes `webhook_url` `${APP_URL}/api/webhooks/assemblyai` plus an auth header. When `APP_URL` is localhost, AssemblyAI cannot call that webhook, so the job is submitted without one and the projects page polls `POST /api/projects/:id/sync-transcript` every 3 seconds. The poll is a development fallback. Production completion is the webhook, and the UI still hears status changes through the Convex live query.

The project becomes `ready` only after the generated timeline passes the zod schema. A provider error, or a timeline that fails that schema, sets `failed` with an error message. `POST /api/projects/:id/retry` starts a new transcription job.

Render: `queued -> rendering -> done | failed`

Every transition is written by exactly one code path. Webhooks are idempotent (safe to receive twice).

## Security

- Buckets are private. Access only via presigned URLs with short expiry (15 min upload, 2 hour download).
- Webhook endpoints verify signatures (Remotion webhook secret, AssemblyAI webhook auth header).
- All routes check that the project belongs to the signed-in user.
- Presigned URLs and secrets are never logged.

## Cost model (estimates, verify with real renders)

- ASR: about $0.0025 to $0.0035 per minute of audio (AssemblyAI `universal-2` $0.15/hr, `universal-3-5-pro` $0.21/hr).
- Remotion Lambda: AWS Lambda compute plus S3, roughly a few cents per 1 minute 1080p render. Measure and log the real number from `getRenderProgress` (it returns cost accrued).
- Remotion licensing: free for individuals and teams of up to 3 people. Check `MANUAL_SETUP.md` before adding a 4th person.
- S3 egress to users is billed by AWS. Add CloudFront or move downloads to R2 when volume grows.

## Extensibility plan (why the MVP will not box you in)

| Future feature | How it fits |
|---|---|
| New caption effects | new fields in template schema, new code in `remotion/effects/`, bump `schemaVersion` |
| Transitions | `transitionIn` / `transitionOut` on clips, implemented as a `TransitionLayer` that takes two clips and a progress value 0 to 1 |
| AI-generated inserts | async job writes a finished clip URL into the timeline as a normal video clip. Renderer never calls the AI |
| Multi-clip editing | `video` track already holds an array of clips with `start`, `in`, `out` |
| Client-side export | same composition, different driver (WebCodecs). Timeline is the contract |
| Cheaper renders | segment caching and an ffmpeg fast path for caption-only projects, chosen by inspecting the timeline |
