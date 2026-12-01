import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  projects: defineTable({
    userId: v.string(),
    title: v.string(),
    status: v.union(
      v.literal("created"),
      v.literal("uploading"),
      v.literal("uploaded"),
      v.literal("transcribing"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    sourceKey: v.string(),
    sourceBytes: v.optional(v.number()),
    thumbKey: v.optional(v.string()),
    durationMs: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    fps: v.optional(v.number()),
    language: v.optional(v.string()),
    providerJobId: v.optional(v.string()),
    audioSeconds: v.optional(v.number()),
    timeline: v.optional(v.any()),
    schemaVersion: v.number(),
    revision: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  transcripts: defineTable({
    projectId: v.id("projects"),
    provider: v.string(),
    model: v.string(),
    providerJobId: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    language: v.optional(v.string()),
    audioSeconds: v.optional(v.number()),
    words: v.optional(v.any()),
    raw: v.optional(v.any()),
    error: v.optional(v.string()),
  })
    .index("by_project", ["projectId"])
    .index("by_provider_job", ["providerJobId"]),

  renders: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("rendering"),
      v.literal("done"),
      v.literal("failed"),
    ),
    remotionRenderId: v.string(),
    remotionBucket: v.string(),
    functionName: v.string(),
    progress: v.number(),
    outputKey: v.optional(v.string()),
    error: v.optional(v.string()),
    renderMs: v.optional(v.number()),
    costUsd: v.optional(v.number()),
    outputSizeBytes: v.optional(v.number()),
    timelineRevision: v.optional(v.number()),
    timelineSnapshot: v.any(),
    plan: v.optional(
      v.union(v.literal("free"), v.literal("creator"), v.literal("pro")),
    ),
    watermark: v.optional(v.boolean()),
    outputWidth: v.optional(v.number()),
    outputHeight: v.optional(v.number()),
    creditsCharged: v.optional(v.number()),
    monthlyCharged: v.optional(v.number()),
    packCharged: v.optional(v.number()),
  })
    .index("by_project", ["projectId"])
    .index("by_remotion_render", ["remotionRenderId"])
    .index("by_user_status", ["userId", "status"]),

  captionTemplates: defineTable({
    templateId: v.string(),
    version: v.number(),
    name: v.string(),
    config: v.any(),
    isPublic: v.boolean(),
    createdBy: v.optional(v.string()),
  }).index("by_template_version", ["templateId", "version"]),

  rateLimits: defineTable({
    key: v.string(),
    count: v.number(),
    windowStartMs: v.number(),
  }).index("by_key", ["key"]),

  events: defineTable({
    name: v.union(
      v.literal("project_created"),
      v.literal("upload_confirmed"),
      v.literal("transcription_started"),
      v.literal("transcription_done"),
      v.literal("project_ready"),
      v.literal("export_started"),
      v.literal("export_done"),
      v.literal("export_failed"),
      v.literal("auto_emphasis_run"),
    ),
    userId: v.string(),
    props: v.any(),
    createdAt: v.number(),
  })
    .index("by_created_at", ["createdAt"])
    .index("by_user_name_created_at", ["userId", "name", "createdAt"]),

  subscriptions: defineTable({
    userId: v.string(),
    provider: v.literal("dodo"),
    providerCustomerId: v.string(),
    providerSubscriptionId: v.string(),
    productId: v.string(),
    plan: v.union(v.literal("free"), v.literal("creator"), v.literal("pro")),
    status: v.union(
      v.literal("active"),
      v.literal("past_due"),
      v.literal("cancelled"),
      v.literal("expired"),
    ),
    currentPeriodStart: v.number(),
    currentPeriodEnd: v.number(),
    cancelAtPeriodEnd: v.boolean(),
    updatedAt: v.number(),
    lastEventId: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_provider_subscription", ["providerSubscriptionId"])
    .index("by_status_and_period_end", ["status", "currentPeriodEnd"]),

  creditBalances: defineTable({
    userId: v.string(),
    monthlyRemaining: v.number(),
    monthlyResetAt: v.number(),
    packRemaining: v.number(),
    packExpiresAt: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  creditLedger: defineTable({
    userId: v.string(),
    delta: v.number(),
    bucket: v.union(v.literal("monthly"), v.literal("pack")),
    reason: v.union(
      v.literal("grant"),
      v.literal("debit"),
      v.literal("refund"),
      v.literal("pack_purchase"),
      v.literal("reset"),
      v.literal("adjustment"),
    ),
    renderId: v.optional(v.id("renders")),
    eventId: v.optional(v.string()),
    idempotencyKey: v.string(),
    createdAt: v.number(),
  })
    .index("by_idempotency_key", ["idempotencyKey"])
    .index("by_user_and_created_at", ["userId", "createdAt"])
    .index("by_render", ["renderId"]),

  billingEvents: defineTable({
    eventId: v.string(),
    type: v.string(),
    processedAt: v.number(),
  }).index("by_event_id", ["eventId"]),
});
