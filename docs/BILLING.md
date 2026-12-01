# Billing

Plans and credits are enforced on the server. The browser can display them. It cannot set them.

Dodo Payments is the intended provider. Until its keys exist, checkout buttons stay disabled and the provider methods throw `not configured`. No Dodo HTTP call is made. Use the simulator below to exercise the same Convex mutations.

## Plans

Defined once in `lib/billing/plans.ts`.

| Plan | Monthly credits | Max length | Max height | Watermark | Exports / day | Concurrent exports |
| --- | --- | --- | --- | --- | --- | --- |
| Free | 3 | 60s | 1280 (720p vertical) | Yes | 3 | 1 |
| Creator | 30 | 90s | 1920 | No | 10 | 1 |
| Pro | 100 | 120s | 1920 | No | 25 | 2 |

`lib/limits.ts` still holds the global upload, transcription, and project caps. Duration, the user daily export cap, and concurrent renders take a plan limit when the export path calls them. The old constants remain the default for callers that do not pass a plan.

Upload confirmation uses the signed-in user's plan duration. Free is 60 seconds, Creator 90, Pro 120. Metadata may be stored up to the longest plan (120 seconds). Export checks the plan again.

## Credits

`creditsForExport({ durationMs })` is `max(1, ceil(durationMs / 60000))`.

- 59s and 60s cost 1 credit.
- 61s and 120s cost 2.
- 121s costs 3.

Monthly credits are spent first. Pack credits are spent only if the pack has not expired. Re-pick and Auto emphasis each cost 0.5 credits, at every emphasis amount. The charge happens in `chargeEmphasisRepick` before the picker runs, and is refunded if the picker throws. A pack is 20 credits and expires 12 months after the latest pack purchase. A new pack purchase extends that expiry for the remaining usable credits. Expired pack credits are ignored.

Free monthly credits reset lazily on the next export attempt after `monthlyResetAt`. Paid monthly credits reset when a subscription activates or renews, to that plan's allowance, and `monthlyResetAt` becomes `currentPeriodEnd`.

A failed or timed-out render refunds the same buckets that were charged. The refund mutation is idempotent.

Access:

- `active` keeps the paid plan, including a short time after `currentPeriodEnd`, until an expire event or a renewal.
- `past_due` and `cancelled` keep the paid plan until `currentPeriodEnd`.
- `expired`, or a non-active subscription past `currentPeriodEnd`, is Free. Monthly credits are capped at the free allowance. Pack credits are left as they are.

A daily Convex cron runs `downgradeExpired` for `past_due` and `cancelled` rows whose period has ended.

## Tables

- `subscriptions`: Dodo customer, subscription, product, plan, status, period, `cancelAtPeriodEnd`, `lastEventId`. Indexed by `userId`, `providerSubscriptionId`, and status plus period end.
- `creditBalances`: one row per user. Monthly remaining and reset time, pack remaining and expiry.
- `creditLedger`: append only. `idempotencyKey` is checked before insert. Debit key is `render:<renderId>:debit` (and `render:<renderId>:debit:pack` when both buckets are charged). Refund key is `render:<renderId>:refund` (and `:pack` when both buckets were charged).
- `billingEvents`: `eventId`, `type`, `processedAt`. `processedAt` is the provider event time, used to drop older events for the same subscription. No card data and no raw payload.

Render rows gain optional `plan`, `watermark`, `outputWidth`, `outputHeight`, `creditsCharged`, `monthlyCharged`, and `packCharged`. Older renders omit them.

## Function guards

| Function | Who can call it | Guard |
| --- | --- | --- |
| `billing.me` | Signed-in browser | `ctx.auth` subject. No user id argument. Returns that user's plan, credits, limits, and the last 20 ledger rows. Logged-out callers get an empty free view. |
| `billing.limitsForServer` | Next.js server | `INTERNAL_API_SECRET` |
| `billing.applySubscriptionEvent` | Next.js server, simulator | `INTERNAL_API_SECRET`. Idempotent by event id. Ignores an event older than the subscription's last applied event. |
| `billing.applyPackPurchase` | Next.js server, simulator | `INTERNAL_API_SECRET`. Idempotent by event id. Ignores a pack event older than the last pack purchase. |
| `billing.grantCredits` | Admin script | `INTERNAL_API_SECRET`, then `actorUserId` must be in Convex env `ADMIN_USER_IDS`. |
| `billing.chargeEmphasisRepick` | Auto-emphasis route | `INTERNAL_API_SECRET`. Debits 0.5 credits. The amount is fixed in the mutation. |
| `billing.refundEmphasisRepick` | Auto-emphasis route, if the picker throws | `INTERNAL_API_SECRET`. Idempotent refund of that 0.5 charge. |
| `billing.reserveExportCredits` | Next.js export route | `INTERNAL_API_SECRET`. Reads the saved timeline. Does not accept watermark, resolution, or credit amounts. |
| `billing.refundExportCredits` | Export route and Remotion webhook | `INTERNAL_API_SECRET`. Idempotent. Does not refund a finished render. |
| `billing.downgradeExpired` | Simulator or a trusted server call | `INTERNAL_API_SECRET` |
| `billing.downgradeExpiredCron` | Convex cron only | `internalMutation`. Not in the public API. |
| `renders.attachLambdaTarget` | Export route, after Lambda accepts the job | `INTERNAL_API_SECRET` and render ownership |

No public mutation in this set changes a plan, a balance, or the ledger unless the server secret matches. A Clerk token is not enough.

## Export path

`POST /api/projects/:id/render` ignores any client body. It calls `reserveExportCredits`, then `startRender` with the watermark flag and output size from that mutation. Those values are copied into Remotion `inputProps`. If Lambda does not start, the route refunds immediately.

The Remotion webhook refunds when a render fails or times out. The progress route does the same if Lambda reports a fatal error, and it does not poll a render that is still `pending:`.

The editor may show the watermark while the displayed plan is Free. That preview is not what the file is rendered with. The file uses `inputProps.watermark` from the server.

## Dodo later

Set these in `.env.local` and in the Convex deployment only where noted. All of them are optional today.

- `DODO_API_KEY`
- `DODO_WEBHOOK_SECRET` (Standard Webhooks secret, often `whsec_...`)
- `DODO_PRODUCT_CREATOR`
- `DODO_PRODUCT_PRO`
- `DODO_PRODUCT_PACK20`
- `ADMIN_USER_IDS` in both Next.js and Convex env, for `grantCredits`

Webhook endpoint: `https://<app>/api/webhooks/dodo`.

Dodo signs with the Standard Webhooks headers `webhook-id`, `webhook-timestamp`, and `webhook-signature`. The route rejects a missing, invalid, or stale (more than 5 minutes) signature with 401. It does not log the body, the signature, or the secret.

Mapped events:

| Dodo type | Internal action |
| --- | --- |
| `subscription.active` | activated. Resets monthly credits. |
| `subscription.renewed` | renewed. Resets monthly credits. |
| `subscription.on_hold`, `subscription.failed`, `payment.failed` | past due. Access continues until period end. |
| `subscription.cancelled` | `cancelAtPeriodEnd`. Access continues until period end. |
| `subscription.expired` | expired. Downgrade to Free and cap monthly credits. |
| `payment.succeeded` for `DODO_PRODUCT_PACK20` | pack purchase |

Product ids are compared only to the env values above. Put the app user id in Dodo `metadata.userId` when checkout is built. Unknown event types are acknowledged and ignored.

`lib/billing/provider.ts` exposes `createCheckout`, `syncSubscription`, and `customerPortalUrl`. Each throws `not configured` until the API key and webhook secret exist, and still does not call the network after that. Pricing buttons say "Payments coming soon" until every Dodo env value is set.

## Testing without Dodo

Dev only. The simulator exits when `NODE_ENV` is `production`.

```bash
pnpm tsx scripts/simulate-billing-event.ts <userId> activate --plan=creator
pnpm tsx scripts/simulate-billing-event.ts <userId> renew --plan=pro
pnpm tsx scripts/simulate-billing-event.ts <userId> fail
pnpm tsx scripts/simulate-billing-event.ts <userId> cancel
pnpm tsx scripts/simulate-billing-event.ts <userId> expire
pnpm tsx scripts/simulate-billing-event.ts <userId> pack
```

`activate` must run before `fail`, `cancel`, or `expire` for that user. The simulator reuses one synthetic subscription id per user.

Grant credits (the admin id must be listed in `ADMIN_USER_IDS`):

```bash
pnpm tsx scripts/grant-credits.ts <adminUserId> <userId> 10 --bucket=monthly
```

The UI reads `billing.me` once from `BillingProvider`. A localStorage value (`captioner.billing.display`) only avoids a plan flicker and is marked `unverified`. Nothing sends it to the server.
