# Data Model (Convex)

Backend is Convex. Auth is Clerk (Convex validates the Clerk JWT). Schema lives in `convex/schema.ts`. Convex adds `_id` and `_creationTime` to every document.

The timeline is stored as one document field (`v.any()`), validated with zod (`lib/timeline/schema.ts`) inside the mutation that writes it. Convex validators cannot express the full timeline shape, so zod is the gate.

## Schema (`convex/schema.ts`)

```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  projects: defineTable({
    userId: v.string(),                     // Clerk identity subject
    title: v.string(),
    status: v.union(
      v.literal("created"), v.literal("uploading"), v.literal("uploaded"),
      v.literal("transcribing"), v.literal("ready"), v.literal("failed"),
    ),
    error: v.optional(v.string()),
    sourceKey: v.string(),                  // S3 key of the original upload
    sourceBytes: v.optional(v.number()),
    thumbKey: v.optional(v.string()),       // S3 key of thumb.jpg, omitted on older projects
    durationMs: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    fps: v.optional(v.number()),
    language: v.optional(v.string()),
    providerJobId: v.optional(v.string()),   // latest AssemblyAI transcript id
    audioSeconds: v.optional(v.number()),     // provider audio duration, for cost tracking
    timeline: v.optional(v.any()),          // Timeline (zod validated on write)
    schemaVersion: v.number(),              // timeline schemaVersion
    deletedAt: v.optional(v.number()),      // soft delete. The row stays so daily project counts are not refunded.
  }).index("by_user", ["userId"]),

  transcripts: defineTable({
    projectId: v.id("projects"),
    provider: v.string(),                   // "assemblyai"
    model: v.string(),                      // e.g. "universal-2"
    providerJobId: v.string(),
    status: v.union(
      v.literal("queued"), v.literal("processing"),
      v.literal("completed"), v.literal("failed"),
    ),
    language: v.optional(v.string()),
    audioSeconds: v.optional(v.number()),   // for cost tracking
    words: v.optional(v.any()),             // normalized Word[]
    raw: v.optional(v.any()),               // raw provider response, never used at render time
    error: v.optional(v.string()),
  })
    .index("by_project", ["projectId"])
    .index("by_provider_job", ["providerJobId"]),

  renders: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    status: v.union(
      v.literal("queued"), v.literal("rendering"),
      v.literal("done"), v.literal("failed"),
    ),
    remotionRenderId: v.string(),
    remotionBucket: v.string(),
    functionName: v.string(),
    progress: v.number(),                   // 0 to 1
    outputKey: v.optional(v.string()),
    error: v.optional(v.string()),
    renderMs: v.optional(v.number()),
    costUsd: v.optional(v.number()),        // from getRenderProgress if available
    timelineSnapshot: v.any(),              // exact timeline used, so exports are reproducible
  })
    .index("by_project", ["projectId"])
    .index("by_remotion_render", ["remotionRenderId"]),

  captionTemplates: defineTable({
    templateId: v.string(),
    version: v.number(),
    name: v.string(),
    config: v.any(),                        // CaptionTemplate (zod validated)
    isPublic: v.boolean(),
    createdBy: v.optional(v.string()),
  }).index("by_template_version", ["templateId", "version"]),
});
```

Billing tables (`subscriptions`, `creditBalances`, `creditLedger`, `billingEvents`) and the optional render snapshot fields (`plan`, `watermark`, `outputWidth`, `outputHeight`, `creditsCharged`, `monthlyCharged`, `packCharged`) are specified in `docs/BILLING.md`. `billing.me` is the only client read. Credit and plan writes require `INTERNAL_API_SECRET`.

## Access rules

- Every query and mutation that touches a project or render checks `ctx.auth.getUserIdentity()` and that `userId` matches. No exceptions.
- **Server-to-server writes** (AssemblyAI and Remotion webhooks arrive at Next.js route handlers, which verify the provider signature first) call dedicated Convex mutations that take a `serverSecret` argument and compare it with `process.env.INTERNAL_API_SECRET` (set in Convex env and in `.env.local`). Those mutations never trust the browser.
- Webhook mutations are idempotent. Look up by `providerJobId` or `remotionRenderId` and ignore duplicates.
- The UI reads status with `useQuery` (live). No polling for upload or render status. Transcription status is live in production, where AssemblyAI calls the webhook. When `APP_URL` is localhost, AssemblyAI cannot reach the webhook, so the app skips `webhook_url` and the projects page calls `POST /api/projects/:id/sync-transcript` every 3 seconds while a project is `transcribing`. That poll is a local development fallback, not the production design.

## Convex limits to respect

Check the current Convex docs, but plan for: about 1 MiB per document, at most 8192 elements per array, limited nesting depth, and field names must not start with `$` or `_`. A 90 second reel has a few hundred words, so a timeline fits. `timelineSnapshot` on renders doubles that per export, which is still small. If a transcript ever approaches the limit, move `words` to Convex file storage and keep a storage id.

## Notes

- `timelineSnapshot` on renders is important. It lets you re-render or debug exactly what a user got.
- Seed `captionTemplates` from `lib/templates/seed/*.json` with an idempotent Convex mutation (`templates.seed`), run once with `npx convex run`.
- The raw provider response is stored on the transcript row as `raw`, separate from the project timeline. The renderer never reads `raw`. Do not log it, and do not log signed URLs or the API key. Log `audioSeconds` (seconds transcribed) for cost tracking.
- No `users` table in the MVP. User identity is the Clerk subject on each row.
