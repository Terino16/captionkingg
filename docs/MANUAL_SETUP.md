# Manual Setup (things only you can do)

Do these before or alongside M0 to M3. Tick them off. Items marked (before M7) can wait until you reach the export milestone.

## 0. Decisions to make first

- [ ] Product name and domain (working name: Captioner).
- [ ] **AWS region** for S3 and Remotion Lambda. Check supported regions with `npx remotion lambda regions` after install. For India-heavy users, ap-south-1 (Mumbai) is worth checking. If quota or support is a problem there, use us-east-1. Pick once, everything uses it.
- [ ] Hosting for the Next.js app (Vercel is the simplest). Note that webhooks and presigned URLs need a public URL.
- [ ] Remotion license check: free for individuals and organizations of up to 3 people, including collaborators. If a 4th person joins the team, buy a Company License. Read https://www.remotion.dev/docs/license

## 1. Accounts to create

- [ ] AWS account (with MFA on the root user).
- [ ] AssemblyAI account and API key (free credits are available for testing).
- [ ] Clerk application (auth).
- [ ] Convex project: run `npx convex dev` once in the repo (log in, create the project). It writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` into `.env.local`.
- [ ] Clerk to Convex: in the Clerk dashboard create a JWT template named `convex`, copy its Issuer URL, then run `npx convex env set CLERK_JWT_ISSUER_DOMAIN <issuer-url>` and `npx convex env set INTERNAL_API_SECRET <same value as in .env.local>`.
- [ ] GitHub repo (private).
- [ ] Vercel project (later, for deploy).
- [ ] Optional: Deepgram account as the fallback ASR provider.

## 2. AWS setup

### 2.1 Safety first

- [ ] Create an AWS Budget with email alerts at $10, $25, $50 per month.
- [ ] Never use the root account for API keys.

### 2.2 Uploads bucket

- [ ] Create S3 bucket `captioner-uploads-<random>` in your chosen region. Block all public access.
- [ ] Add this CORS configuration (replace the origins with your real ones):

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedOrigins": ["http://localhost:3000", "https://YOUR-DOMAIN"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

- [ ] Add a lifecycle rule on the uploads bucket (`captioner-uploads-*`): expire objects under `u/` after 30 days.

```json
{
  "Rules": [
    {
      "ID": "expire-user-uploads-30d",
      "Status": "Enabled",
      "Filter": { "Prefix": "u/" },
      "Expiration": { "Days": 30 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}
```

Apply with AWS CLI:

```bash
aws s3api put-bucket-lifecycle-configuration \
  --bucket captioner-uploads-<random> \
  --lifecycle-configuration file://uploads-lifecycle.json
```

### 2.3 App IAM user (for the Next.js server)

- [ ] Create IAM user `captioner-app` (no console access) with a policy allowing `s3:PutObject`, `s3:GetObject`, `s3:HeadObject`/`s3:ListBucket` on the uploads bucket only. Create an access key. Save as `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`.

### 2.4 Remotion Lambda (before M7)

Follow the official guide, it is short: https://www.remotion.dev/docs/lambda/setup . Summary:

1. Install: `npx remotion add @remotion/lambda` (or install exact versions as in `REMOTION_LAMBDA.md`).
2. In AWS IAM, create a **policy** `remotion-lambda-policy` with the JSON printed by `npx remotion lambda policies role`.
3. Create a **role** for the Lambda use case, attach that policy, and name it exactly `remotion-lambda-role`.
4. Create an IAM **user** `remotion-user` (no console access). Add an inline policy with the JSON printed by `npx remotion lambda policies user`.
5. Create an access key for `remotion-user`. Put in `.env` as `REMOTION_AWS_ACCESS_KEY_ID` and `REMOTION_AWS_SECRET_ACCESS_KEY`.
6. Validate: `npx remotion lambda policies validate`.
7. Check concurrency: `npx remotion lambda quotas`. New accounts can have low limits. Request an increase with `npx remotion lambda quotas increase` (or via the AWS Service Quotas console) and wait for approval.
8. Deploy the function: `npx remotion lambda functions deploy`. Copy the function name it prints into `REMOTION_FUNCTION_NAME`.
9. Deploy the site (after M1 exists): `npm run remotion:deploy-site`. Copy the `serveUrl` into `REMOTION_SERVE_URL`.
10. Add an S3 lifecycle rule on the Remotion-created bucket (`remotionlambda-*`) to expire render outputs under `renders/` after 7 days:

```json
{
  "Rules": [
    {
      "ID": "expire-remotion-renders-7d",
      "Status": "Enabled",
      "Filter": { "Prefix": "renders/" },
      "Expiration": { "Days": 7 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}
```

Apply with AWS CLI:

```bash
aws s3api put-bucket-lifecycle-configuration \
  --bucket remotionlambda-<region>-<id> \
  --lifecycle-configuration file://remotion-lifecycle.json
```

Redo step 9 every time you change anything under `remotion/`.

## 3. Local development helpers

- [ ] Install a tunnel (ngrok or cloudflared) if you want AssemblyAI to call your machine. If `APP_URL` stays `http://localhost:3000`, the app does not register a webhook. The projects page polls until transcription finishes. Point `APP_URL` at the tunnel origin when you want to exercise the production webhook.
- [ ] Install Node 20+ and a package manager (pnpm or npm).
- [ ] Install the Cursor extension/setup and open the repo with `AGENTS.md` at the root.

## 4. Environment variables

Create `.env.local` (never commit). Create `.env.example` with the same keys and empty values.

```
# App
APP_URL=http://localhost:3000

# Auth (Clerk)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=

# Convex (written by `npx convex dev`)
CONVEX_DEPLOYMENT=
NEXT_PUBLIC_CONVEX_URL=
CLERK_JWT_ISSUER_DOMAIN=
INTERNAL_API_SECRET=

# AWS (app server user)
AWS_REGION=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
S3_UPLOADS_BUCKET=

# Remotion Lambda
REMOTION_AWS_REGION=
REMOTION_AWS_ACCESS_KEY_ID=
REMOTION_AWS_SECRET_ACCESS_KEY=
REMOTION_FUNCTION_NAME=
REMOTION_SERVE_URL=
REMOTION_WEBHOOK_SECRET=

# ASR
ASSEMBLYAI_API_KEY=
ASSEMBLYAI_WEBHOOK_SECRET=

# Optional: comma-separated Clerk user IDs allowed to view /admin/costs
ADMIN_USER_IDS=
```

Keep `AWS_REGION` and `REMOTION_AWS_REGION` equal.

## 5. Test pack (needed by M5 and M8)

- [ ] Collect **20 real reels** (30 to 90 s): 6 English, 5 Hindi, 5 Hinglish, 2 noisy or music-heavy, 2 fast speech. Include a few screen-recorded or phone videos (variable frame rate).
- [ ] Put them in a private folder, not in the git repo.
- [ ] For 5 of them, write down the exact start time (in ms) of 10 words by scrubbing in an editor. This is your ground truth for sync checks.
- [ ] Create a sheet to log per reel: ASR provider, model, sync error (mean and max), render time, render cost, font or effect issues.

## 6. Fonts

- [ ] Choose 6 to 8 fonts that are free for commercial use (Google Fonts are fine).
- [ ] At least 2 must support Devanagari for Hindi and Hinglish.
- [ ] Add them to the fonts registry only after checking they render the same in preview and on Lambda.

## 7. Cursor workflow tips

- Keep `AGENTS.md` in the repo root. Attach the relevant `docs/*.md` with @ in each prompt.
- One milestone per chat. Ask for a plan first, then implementation.
- Commit after each milestone. If Cursor changes the architecture, point it back to `AGENTS.md` rules 1 to 8.
- After any change under `remotion/`, test with `npm run remotion:studio` before deploying the site.

## 8. Launch checklist (after M8)

- [ ] Lambda concurrency quota approved.
- [ ] Budgets and alerts active, lifecycle rules in place.
- [ ] Webhook secrets set and verified in production.
- [ ] Privacy policy and terms (you store user videos and transcripts).
- [ ] Remotion license situation confirmed for your team size.
- [ ] Error monitoring (Sentry or similar) added.
