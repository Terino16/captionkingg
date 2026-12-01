import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { requireServerSecret } from "./serverSecret";

export const renderStatus = v.union(
  v.literal("queued"),
  v.literal("rendering"),
  v.literal("done"),
  v.literal("failed"),
);

const renderSummary = v.object({
  _id: v.id("renders"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  status: renderStatus,
  remotionRenderId: v.string(),
  remotionBucket: v.string(),
  functionName: v.string(),
  progress: v.number(),
  outputKey: v.union(v.string(), v.null()),
  error: v.union(v.string(), v.null()),
  renderMs: v.union(v.number(), v.null()),
  costUsd: v.union(v.number(), v.null()),
  outputSizeBytes: v.union(v.number(), v.null()),
  timelineRevision: v.union(v.number(), v.null()),
});

async function userHasActiveRender(ctx: QueryCtx, userId: string): Promise<boolean> {
  const queued = await ctx.db
    .query("renders")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "queued"))
    .first();
  if (queued) {
    return true;
  }
  const rendering = await ctx.db
    .query("renders")
    .withIndex("by_user_status", (q) => q.eq("userId", userId).eq("status", "rendering"))
    .first();
  return rendering !== null;
}

export const hasActiveForUser = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    return userHasActiveRender(ctx, args.userId);
  },
});

export const createForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    remotionRenderId: v.string(),
    remotionBucket: v.string(),
    functionName: v.string(),
    timelineRevision: v.number(),
    timelineSnapshot: v.any(),
  },
  returns: v.union(
    v.object({ status: v.literal("created"), renderId: v.id("renders") }),
    v.object({ status: v.literal("active_render_exists") }),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    if (await userHasActiveRender(ctx, args.userId)) {
      return { status: "active_render_exists" as const };
    }
    const renderId = await ctx.db.insert("renders", {
      projectId: args.projectId,
      userId: args.userId,
      status: "queued",
      remotionRenderId: args.remotionRenderId,
      remotionBucket: args.remotionBucket,
      functionName: args.functionName,
      progress: 0,
      timelineRevision: args.timelineRevision,
      timelineSnapshot: args.timelineSnapshot,
    });
    return { status: "created" as const, renderId };
  },
});

export const getForServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    renderId: v.id("renders"),
  },
  returns: v.union(
    v.object({
      _id: v.id("renders"),
      projectId: v.id("projects"),
      projectTitle: v.string(),
      status: renderStatus,
      remotionRenderId: v.string(),
      remotionBucket: v.string(),
      functionName: v.string(),
      progress: v.number(),
      outputKey: v.union(v.string(), v.null()),
      error: v.union(v.string(), v.null()),
      renderMs: v.union(v.number(), v.null()),
      costUsd: v.union(v.number(), v.null()),
      outputSizeBytes: v.union(v.number(), v.null()),
      timelineRevision: v.union(v.number(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db.get(args.renderId);
    if (!render || render.userId !== args.userId) {
      return null;
    }
    const project = await ctx.db.get(render.projectId);
    return {
      _id: render._id,
      projectId: render.projectId,
      projectTitle: project?.title ?? "captioned-video",
      status: render.status,
      remotionRenderId: render.remotionRenderId,
      remotionBucket: render.remotionBucket,
      functionName: render.functionName,
      progress: render.progress,
      outputKey: render.outputKey ?? null,
      error: render.error ?? null,
      renderMs: render.renderMs ?? null,
      costUsd: render.costUsd ?? null,
      outputSizeBytes: render.outputSizeBytes ?? null,
      timelineRevision: render.timelineRevision ?? null,
    };
  },
});

export const updateProgress = mutation({
  args: {
    serverSecret: v.string(),
    remotionRenderId: v.string(),
    progress: v.number(),
    costUsd: v.union(v.number(), v.null()),
  },
  returns: v.object({
    ignored: v.boolean(),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db
      .query("renders")
      .withIndex("by_remotion_render", (q) =>
        q.eq("remotionRenderId", args.remotionRenderId),
      )
      .unique();
    if (!render || render.status === "done" || render.status === "failed") {
      return { ignored: true };
    }
    const clamped = Math.max(0, Math.min(1, args.progress));
    await ctx.db.patch(render._id, {
      status: "rendering",
      progress: Math.max(render.progress, clamped),
      ...(args.costUsd === null ? {} : { costUsd: args.costUsd }),
    });
    return { ignored: false };
  },
});

export const markDone = mutation({
  args: {
    serverSecret: v.string(),
    remotionRenderId: v.string(),
    outputKey: v.union(v.string(), v.null()),
    renderMs: v.union(v.number(), v.null()),
    costUsd: v.union(v.number(), v.null()),
    outputSizeBytes: v.union(v.number(), v.null()),
  },
  returns: v.object({
    ignored: v.boolean(),
    userId: v.union(v.string(), v.null()),
    projectId: v.union(v.id("projects"), v.null()),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db
      .query("renders")
      .withIndex("by_remotion_render", (q) =>
        q.eq("remotionRenderId", args.remotionRenderId),
      )
      .unique();
    if (!render) {
      return { ignored: true, userId: null, projectId: null };
    }
    if (render.status === "done") {
      // Allow filling in missing metadata (e.g. size/cost) without regressing status.
      const patch: Record<string, unknown> = {};
      if (render.outputKey === undefined && args.outputKey !== null) {
        patch.outputKey = args.outputKey;
      }
      if (render.renderMs === undefined && args.renderMs !== null) {
        patch.renderMs = args.renderMs;
      }
      if (render.costUsd === undefined && args.costUsd !== null) {
        patch.costUsd = args.costUsd;
      }
      if (render.outputSizeBytes === undefined && args.outputSizeBytes !== null) {
        patch.outputSizeBytes = args.outputSizeBytes;
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(render._id, patch);
      }
      return { ignored: true, userId: render.userId, projectId: render.projectId };
    }
    await ctx.db.patch(render._id, {
      status: "done",
      progress: 1,
      error: undefined,
      ...(args.outputKey === null ? {} : { outputKey: args.outputKey }),
      ...(args.renderMs === null ? {} : { renderMs: args.renderMs }),
      ...(args.costUsd === null ? {} : { costUsd: args.costUsd }),
      ...(args.outputSizeBytes === null
        ? {}
        : { outputSizeBytes: args.outputSizeBytes }),
    });
    return { ignored: false, userId: render.userId, projectId: render.projectId };
  },
});

export const markFailed = mutation({
  args: {
    serverSecret: v.string(),
    remotionRenderId: v.string(),
    error: v.string(),
  },
  returns: v.object({
    ignored: v.boolean(),
    userId: v.union(v.string(), v.null()),
    projectId: v.union(v.id("projects"), v.null()),
    renderId: v.union(v.id("renders"), v.null()),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db
      .query("renders")
      .withIndex("by_remotion_render", (q) =>
        q.eq("remotionRenderId", args.remotionRenderId),
      )
      .unique();
    if (!render || render.status === "done" || render.status === "failed") {
      return {
        ignored: true,
        userId: render?.userId ?? null,
        projectId: render?.projectId ?? null,
        renderId: render?._id ?? null,
      };
    }
    await ctx.db.patch(render._id, {
      status: "failed",
      error: args.error.slice(0, 500),
    });
    return {
      ignored: false,
      userId: render.userId,
      projectId: render.projectId,
      renderId: render._id,
    };
  },
});

export const attachLambdaTarget = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    renderId: v.id("renders"),
    remotionRenderId: v.string(),
    remotionBucket: v.string(),
    functionName: v.string(),
  },
  returns: v.object({ attached: v.boolean() }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const render = await ctx.db.get(args.renderId);
    if (!render || render.userId !== args.userId) {
      throw new ConvexError({ code: "not_found", message: "Render not found" });
    }
    if (render.status === "done" || render.status === "failed") {
      return { attached: false };
    }
    if (args.remotionRenderId.length === 0 || args.remotionRenderId.startsWith("pending")) {
      return { attached: false };
    }
    await ctx.db.patch(render._id, {
      remotionRenderId: args.remotionRenderId,
      remotionBucket: args.remotionBucket,
      functionName: args.functionName,
      status: "rendering",
    });
    return { attached: true };
  },
});

export const listForProject = query({
  args: {
    projectId: v.string(),
  },
  returns: v.array(renderSummary),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = identity?.subject;
    if (!userId) {
      return [];
    }
    const normalizedId = ctx.db.normalizeId("projects", args.projectId);
    if (!normalizedId) {
      return [];
    }
    const project = await ctx.db.get(normalizedId);
    if (!project || project.userId !== userId) {
      return [];
    }
    const rows = await ctx.db
      .query("renders")
      .withIndex("by_project", (q) => q.eq("projectId", normalizedId))
      .order("desc")
      .take(10);

    return rows.map((row) => ({
      _id: row._id,
      _creationTime: row._creationTime,
      projectId: row.projectId,
      status: row.status,
      remotionRenderId: row.remotionRenderId,
      remotionBucket: row.remotionBucket,
      functionName: row.functionName,
      progress: row.progress,
      outputKey: row.outputKey ?? null,
      error: row.error ?? null,
      renderMs: row.renderMs ?? null,
      costUsd: row.costUsd ?? null,
      outputSizeBytes: row.outputSizeBytes ?? null,
      timelineRevision: row.timelineRevision ?? null,
    }));
  },
});
