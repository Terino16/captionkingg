# Security Audit (M8a)

Audit of every Next.js route handler, server page, and Convex function in the codebase.

## Security headers (`next.config.ts`)

Applied to all routes (`/(.*)`):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

A strict Content-Security-Policy was intentionally deferred until Clerk, Convex WebSockets, S3 presigned video playback, and Remotion Player media loading are verified against it in staging.

## Audit table

| Route or function | Auth | Ownership | Validation | Status | Fixes made |
|---|---|---|---|---|---|
| `POST /api/projects` | Clerk `auth()` (401) | Scoped to Clerk `userId` | Zod `createProjectBody` + `checkUploadSize` + `checkDailyProjectLimit` | Pass | Added rate limit (`projects:create`), daily project limit, and `project_created` event |
| `POST /api/projects/[id]/confirm-upload` | Clerk `auth()` (401) | `api.projects.getForServer` checks `project.userId === userId` | Zod `confirmUploadBody` + S3 HEAD type/size check + plan `checkVideoDuration` + `checkDailyTranscriptionLimit` | Pass | Duration cap comes from the user's plan |
| `POST /api/projects/[id]/retry` | Clerk `auth()` (401) | `api.projects.getForServer` checks `project.userId === userId` | Zod `videoMetadata` check + status must be `failed` | Pass | None needed |
| `POST /api/projects/[id]/sync-transcript` | Clerk `auth()` (401) | `api.projects.getForServer` checks `project.userId === userId` | Path `id` checked against Convex `v.id("projects")`; poll only allowed on localhost | Pass | Added rate limit (`projects:sync-transcript`) |
| `GET /api/projects/[id]/source-url` | Clerk `auth()` (401) | `api.projects.getForServer` checks `project.userId === userId` | Path `id` checked against Convex `v.id("projects")`; never logs signed URL | Pass | None needed |
| `PATCH /api/projects/[id]/timeline` | Clerk `auth()` (401) | `api.projects.saveTimeline` checks `project.userId === userId` | Zod `{ revision, timeline: Timeline }` + optimistic concurrency `409` | Pass | Added generous rate limit (`projects:timeline`, 120/min for autosave) |
| `POST /api/projects/[id]/render` | Clerk `auth()` (401) | `api.projects.getForRenderServer` checks `project.userId === userId` | Saved timeline inside `reserveExportCredits`. Client cannot set watermark, resolution, or credits. | Pass | Plan limits, credit debit, and server-built render settings |
| `GET /api/renders/[id]` | Clerk `auth()` (401) | `api.renders.getForServer` checks `render.userId === userId` | Path `id` checked against Convex `v.id("renders")`; never logs presigned download URL | Pass | Added `export_done` / `export_failed` event recording |
| `POST /api/webhooks/assemblyai` | `authorizeWebhookHeader` (timing-safe secret compare, 401) | Scoped by `providerJobId` in Convex | Zod webhook payload parse in provider; idempotent commit | Pass | Removed presigned URL persistence from `lib/asr/finishTranscript.ts` (uses non-secret `https://source.invalid/...` placeholder in saved timeline) |
| `POST /api/webhooks/remotion` | `appRouterWebhook` HMAC verification with `REMOTION_WEBHOOK_SECRET` | Scoped by `remotionRenderId` in Convex | Typed payload normalization; idempotent `markDone` / `markFailed` / `refundExportCredits` | Pass | Failed and timed-out renders refund credits | 
| `POST /api/webhooks/dodo` | Standard Webhooks HMAC (`webhook-id`, `webhook-timestamp`, `webhook-signature`) with `DODO_WEBHOOK_SECRET`, 401 if missing or stale | Server secret mutation. User id comes from verified metadata, not the browser. | Zod envelope. Idempotent event id. Older events for the same subscription are ignored. | Pass | No payload, signature, or secret logging |
| `GET /projects`, `GET /projects/[id]` | Clerk `auth()` (redirects to `/sign-in`) | Live Convex queries enforce `identity.subject === userId` | `ctx.db.normalizeId` prevents malformed ID crashes | Pass | Added `loading.tsx`, `app/error.tsx`, `app/not-found.tsx` |
| `GET /admin/costs` | Clerk `auth()` + `ADMIN_USER_IDS` allowlist (404 for non-admins) | Admin-only aggregate view | Convex `getAdminCostSummary` requires `serverSecret` | Pass | New admin page gated by `ADMIN_USER_IDS` |
| `convex/projects.ts` (`listMine`, `getMine`) | `ctx.auth.getUserIdentity()` | `by_user` index / `project.userId === userId` | Convex arg validators + `normalizeId` | Pass | None needed |
| `convex/projects.ts` (`createForServer`, `getForServer`, `getForRenderServer`, `markUploaded`, `markFailed`, `saveTimeline`) | `requireServerSecret` | Explicit `project.userId === args.userId` check | Convex arg validators + Zod `Timeline.safeParse` in `saveTimeline` | Pass | None needed |
| `convex/transcripts.ts` (`getJobForServer`, `claimTranscription`, `commitTranscript`) | `requireServerSecret` | `claimTranscription` checks `project.userId === args.userId`; job mutations scoped by `providerJobId` | Convex arg validators + Zod `Timeline.safeParse` | Pass | Exposed `userId` on `getJobForServer` for server-side analytics only |
| `convex/renders.ts` (`listForProject`) | `ctx.auth.getUserIdentity()` | Verifies `project.userId === userId` before reading renders | Convex arg validators + `normalizeId` | Pass | None needed |
| `convex/renders.ts` (`hasActiveForUser`, `createForServer`, `getForServer`, `updateProgress`, `markDone`, `markFailed`) | `requireServerSecret` | `getForServer` checks `render.userId === args.userId`; status mutations scoped by `remotionRenderId` | Convex arg validators; idempotent terminal states | Pass | None needed |
| `convex/rateLimits.ts` (`consume`) | `requireServerSecret` | Keyed per `route:userId:windowStartMs` | Convex union validator for `route` | Pass | New server-only mutation |
| `convex/events.ts` (`record`, `getDailyUsageForUser`, `getAdminCostSummary`) | `requireServerSecret` | Usage scoped by `userId`; admin summary server-only | `sanitizeEventProps` strips URLs, long strings, and non-allowlisted keys | Pass | New server-only functions |

## Logging check

- Verified all `console.*` calls under `app/`, `lib/`, `convex/`, and `components/`.
- No route or library logs secrets, presigned URLs, or transcript text. Only project IDs, job IDs, and aggregate counts/seconds are logged.

## Remaining gaps (not fixed in M8a)

1. **Resolution cap from PRD (`1080x1920`)**: `docs/PRD_MVP.md` mentions rejecting files exceeding `1080x1920`. Currently `confirm-upload` enforces size (200 MB) and duration (90 s) but allows 4K/higher-resolution phone uploads (which Remotion scales down to composition dimensions). Add a dimension check in `lib/limits.ts` if you want to reject >1080p uploads outright.
2. **`POST /api/projects/[id]/retry` rate limit**: Retry is gated by `status === "failed"` and Clerk auth, but does not yet have a dedicated rate limit bucket.
3. **Strict Content-Security-Policy**: Deferred until Clerk, Convex, S3 video playback, and Remotion Player domains are pinned in production.
4. **Rate-limit row cleanup**: `rateLimits` rows accumulate per minute window. Add a Convex cron job in a future pass to prune rows older than 24 hours.
