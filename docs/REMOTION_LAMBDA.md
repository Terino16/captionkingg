# Remotion Lambda Notes

Official docs are the source of truth: https://www.remotion.dev/docs/lambda . This file lists how we use it and what to watch for.

## Packages

```
npm i --save-exact remotion @remotion/cli @remotion/lambda @remotion/player @remotion/google-fonts @remotion/bundler
```

- All `remotion` and `@remotion/*` packages must be the **same exact version**. No `^`.
- `@remotion/lambda` is for deploy and server code. In API routes import from `@remotion/lambda/client` (the light client).
- `@remotion/player` is imported only in client components.

## npm scripts (add to package.json)

```json
{
  "remotion:studio": "remotion studio remotion/index.ts",
  "remotion:deploy-function": "remotion lambda functions deploy",
  "remotion:deploy-site": "remotion lambda sites create remotion/index.ts --site-name=captioner",
  "remotion:policies-validate": "remotion lambda policies validate",
  "remotion:quotas": "remotion lambda quotas"
}
```

## Composition

- One composition, id `CaptionedVideo`, props = `{ timeline: Timeline, template: CaptionTemplate }`.
- Duration, fps and size come from `calculateMetadata` reading `timeline` (`durationMs`, `fps`, `width`, `height`).
- Layers: `VideoLayer` (uses `<OffthreadVideo>`), `CaptionLayer`. Later: `TransitionLayer`, `OverlayLayer`.
- Fonts are loaded at module level through the registry so both preview and Lambda have them.

## Deploying (CLI, done by you, see MANUAL_SETUP)

1. `npx remotion lambda functions deploy` creates the render function. Note its name (contains the Remotion version).
2. `npx remotion lambda sites create remotion/index.ts --site-name=captioner` bundles and uploads the site. Note the printed `serveUrl`.
3. Put `REMOTION_AWS_REGION`, `REMOTION_FUNCTION_NAME`, `REMOTION_SERVE_URL` in env.

Redeploy the **site** whenever anything under `remotion/` or the fonts registry changes. Redeploy the **function** only when the Remotion version changes (or to change memory/timeout/disk).

## Triggering a render (server only, `lib/aws/remotion.ts`)

```ts
import { renderMediaOnLambda } from "@remotion/lambda/client";

const { renderId, bucketName } = await renderMediaOnLambda({
  region: env.REMOTION_AWS_REGION,
  functionName: env.REMOTION_FUNCTION_NAME,
  serveUrl: env.REMOTION_SERVE_URL,
  composition: "CaptionedVideo",
  inputProps: { timeline, template },   // video src must be a presigned URL valid for 1h+
  codec: "h264",
  privacy: "private",                   // serve downloads through presigned URLs
  maxRetries: 1,                        // failed chunks are retried
  downloadBehavior: { type: "download", fileName: `${projectSlug}.mp4` },
  webhook: {
    url: `${env.APP_URL}/api/webhooks/remotion`,
    secret: env.REMOTION_WEBHOOK_SECRET,
  },
});
```

- Save `renderId` and `bucketName` in the `renders` table immediately.
- Verify exact option names against the current docs for the installed version (`renderMediaOnLambda`, `getRenderProgress`, webhooks).
- `framesPerLambda`: leave the default at first. After MVP renders work, test values to trade speed against cost.

## Progress and completion

- Webhook (preferred): use `appRouterWebhook()` from `@remotion/lambda/client` in `app/api/webhooks/remotion/route.ts`. It verifies the signature. Handle `onSuccess`, `onError`, `onTimeout`. Make handlers idempotent.
- The UI subscribes to the Convex `renders` row (live query), so the webhook handler only updates that row.
- Polling fallback: `getRenderProgress({ renderId, bucketName, functionName, region })` every 2 s from `GET /api/renders/:id`. Use `overallProgress`, `done`, `fatalErrorEncountered`, `outputFile`, and the accrued cost field if present. Store the cost for cost-per-render tracking.
- Download: create a presigned URL for the output (`presignUrl()` from `@remotion/lambda/client`, or an S3 presign of the output key).

## Gotchas

- **Concurrency quota.** New AWS accounts can have a low Lambda concurrency limit. Check with `npx remotion lambda quotas` and request an increase before launch. One render uses many concurrent Lambdas.
- **Region.** Use the same region for the uploads bucket and the function. Check supported regions with `npx remotion lambda regions`.
- **Timeouts and disk.** Long or high-bitrate sources may need more memory, disk or timeout. These are set when deploying the function.
- **Presigned URL expiry.** Set longer than the render could take. An expired source URL fails every chunk.
- **Fonts.** If a font is missing on Lambda, Chrome silently falls back and the export differs from preview. Always compare a `remotion still` from Lambda against the preview.
- **CORS.** The Player in the browser loads the video from S3. The uploads bucket needs a CORS rule allowing GET from your app origin.
- **Cold starts** add a few seconds to the first render after idle. Normal.
- **Cleanup.** Remotion keeps chunks and outputs in its bucket. Add an S3 lifecycle rule to expire `renders/` objects after 7 to 30 days.
- **Licensing.** Free for individuals and organizations of up to 3 people. If the team grows to 4 or more (collaborators count), a Company License is required.

## Local testing before Lambda

- `npm run remotion:studio` to design layers with a hard-coded timeline.
- `npx remotion render remotion/index.ts CaptionedVideo out.mp4 --props=./fixtures/timeline.json` to render locally and check that output matches the preview.
- Only then move to Lambda. This separates "my composition is wrong" from "my AWS setup is wrong".
