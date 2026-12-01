import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireServerSecret } from "./serverSecret";
import {
  aggregateCosts,
  sanitizeEventProps,
  type AnalyticsEventName,
  type StoredCostEvent,
} from "../lib/analytics/costs";
import { projectsCreatedOnDay } from "../lib/projects/usage";

export const eventNameValidator = v.union(
  v.literal("project_created"),
  v.literal("upload_confirmed"),
  v.literal("transcription_started"),
  v.literal("transcription_done"),
  v.literal("project_ready"),
  v.literal("export_started"),
  v.literal("export_done"),
  v.literal("export_failed"),
  v.literal("auto_emphasis_run"),
);

export const record = mutation({
  args: {
    serverSecret: v.string(),
    name: eventNameValidator,
    userId: v.string(),
    props: v.any(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const rawProps =
      typeof args.props === "object" && args.props !== null
        ? (args.props as Record<string, unknown>)
        : {};
    await ctx.db.insert("events", {
      name: args.name,
      userId: args.userId,
      props: sanitizeEventProps(rawProps),
      createdAt: Date.now(),
    });
    return null;
  },
});

export const getDailyUsageForUser = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    dayStartMs: v.number(),
    projectId: v.optional(v.id("projects")),
  },
  returns: v.object({
    projectsCreatedToday: v.number(),
    transcriptionSecondsToday: v.number(),
    userExportsToday: v.number(),
    projectExportsToday: v.number(),
    autoEmphasisToday: v.number(),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);

    const projects = await ctx.db
      .query("projects")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(100);
    const projectsCreatedToday = projectsCreatedOnDay(
      projects.map((project) => project._creationTime),
      args.dayStartMs,
    );

    const transcriptionEvents = await ctx.db
      .query("events")
      .withIndex("by_user_name_created_at", (q) =>
        q
          .eq("userId", args.userId)
          .eq("name", "transcription_done")
          .gte("createdAt", args.dayStartMs),
      )
      .take(200);
    const transcriptionSecondsToday = transcriptionEvents.reduce((sum, ev) => {
      const props =
        typeof ev.props === "object" && ev.props !== null
          ? (ev.props as Record<string, unknown>)
          : {};
      const sec =
        typeof props.seconds === "number" && Number.isFinite(props.seconds)
          ? Math.max(0, props.seconds)
          : 0;
      return sum + sec;
    }, 0);

    const exportEvents = await ctx.db
      .query("events")
      .withIndex("by_user_name_created_at", (q) =>
        q
          .eq("userId", args.userId)
          .eq("name", "export_started")
          .gte("createdAt", args.dayStartMs),
      )
      .take(200);
    const userExportsToday = exportEvents.length;
    const projectExportsToday = args.projectId
      ? exportEvents.filter((ev) => {
          const props =
            typeof ev.props === "object" && ev.props !== null
              ? (ev.props as Record<string, unknown>)
              : {};
          return props.projectId === args.projectId;
        }).length
      : 0;

    const autoEmphasisEvents = await ctx.db
      .query("events")
      .withIndex("by_user_name_created_at", (q) =>
        q
          .eq("userId", args.userId)
          .eq("name", "auto_emphasis_run")
          .gte("createdAt", args.dayStartMs),
      )
      .take(200);

    return {
      projectsCreatedToday,
      transcriptionSecondsToday,
      userExportsToday,
      projectExportsToday,
      autoEmphasisToday: autoEmphasisEvents.length,
    };
  },
});

const costBucketValidator = v.object({
  transcriptionSeconds: v.number(),
  transcriptionCostUsd: v.number(),
  lambdaCostUsd: v.number(),
  totalCostUsd: v.number(),
  exportsDone: v.number(),
  exportsFailed: v.number(),
});

export const getAdminCostSummary = query({
  args: {
    serverSecret: v.string(),
  },
  returns: v.object({
    totals: costBucketValidator,
    byDay: v.array(costBucketValidator.extend({ day: v.string() })),
    byUser: v.array(costBucketValidator.extend({ userId: v.string() })),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const rows = await ctx.db
      .query("events")
      .withIndex("by_created_at")
      .order("desc")
      .take(5000);

    const events: StoredCostEvent[] = rows.map((row) => ({
      name: row.name as AnalyticsEventName,
      userId: row.userId,
      props:
        typeof row.props === "object" && row.props !== null
          ? (row.props as Record<string, unknown>)
          : {},
      createdAt: row.createdAt,
    }));

    return aggregateCosts(events);
  },
});
