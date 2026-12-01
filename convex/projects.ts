import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireServerSecret } from "./serverSecret";
import { authorizeDelete, authorizeOwnedProject, authorizeRename } from "../lib/projects/access";
import { humanFailureReason } from "../lib/projects/status";
import { templateIdFromTimeline } from "../lib/projects/templateId";
import { projectsCreatedOnDay } from "../lib/projects/usage";
import { ABSOLUTE_MAX_DURATION_MS } from "../lib/billing/plans";
import { MAX_PROJECTS_PER_USER_PER_DAY } from "../lib/limits";
import { Timeline } from "../lib/timeline/schema";
import { sourceObjectKey, thumbObjectKey } from "../lib/uploads/request";

export const projectStatus = v.union(
  v.literal("created"),
  v.literal("uploading"),
  v.literal("uploaded"),
  v.literal("transcribing"),
  v.literal("ready"),
  v.literal("failed"),
);

const projectListItem = v.object({
  _id: v.id("projects"),
  _creationTime: v.number(),
  title: v.string(),
  status: projectStatus,
  durationMs: v.optional(v.number()),
  templateId: v.optional(v.string()),
  hasThumbnail: v.boolean(),
  hasExport: v.boolean(),
  error: v.optional(v.string()),
});

export const createForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    title: v.string(),
    extension: v.union(v.literal("mp4"), v.literal("mov")),
    sourceBytes: v.number(),
  },
  returns: v.object({
    projectId: v.id("projects"),
    key: v.string(),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const projectId = await ctx.db.insert("projects", {
      userId: args.userId,
      title: args.title,
      status: "created",
      sourceKey: "pending",
      sourceBytes: args.sourceBytes,
      schemaVersion: 1,
      revision: 0,
    });
    const key = sourceObjectKey(args.userId, projectId, args.extension);
    await ctx.db.patch(projectId, { sourceKey: key });
    return { projectId, key };
  },
});

export const getForServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.union(
    v.object({
      status: projectStatus,
      sourceKey: v.string(),
      sourceBytes: v.union(v.number(), v.null()),
      providerJobId: v.union(v.string(), v.null()),
      width: v.union(v.number(), v.null()),
      height: v.union(v.number(), v.null()),
      fps: v.union(v.number(), v.null()),
      durationMs: v.union(v.number(), v.null()),
      error: v.union(v.string(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      return null;
    }
    return {
      status: project.status,
      sourceKey: project.sourceKey,
      sourceBytes: project.sourceBytes ?? null,
      providerJobId: project.providerJobId ?? null,
      width: project.width ?? null,
      height: project.height ?? null,
      fps: project.fps ?? null,
      durationMs: project.durationMs ?? null,
      error: project.error ?? null,
    };
  },
});

export const getForRenderServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.union(
    v.object({
      status: projectStatus,
      title: v.string(),
      sourceKey: v.string(),
      timeline: v.any(),
      revision: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      return null;
    }
    return {
      status: project.status,
      title: project.title,
      sourceKey: project.sourceKey,
      timeline: project.timeline ?? null,
      revision: project.revision ?? 0,
    };
  },
});

export const markUploaded = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    width: v.number(),
    height: v.number(),
    fps: v.number(),
    durationMs: v.number(),
  },
  returns: v.object({
    projectId: v.id("projects"),
    status: v.literal("uploaded"),
  }),
  handler: async (ctx, args): Promise<{ projectId: Id<"projects">; status: "uploaded" }> => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.status !== "created" && project.status !== "uploaded") {
      throw new ConvexError({
        code: "conflict",
        message: "This project is not waiting for an upload",
      });
    }
    assertVideoMetadata(args);
    await ctx.db.patch(project._id, {
      status: "uploaded",
      width: args.width,
      height: args.height,
      fps: args.fps,
      durationMs: args.durationMs,
      error: undefined,
    });
    return { projectId: project._id, status: "uploaded" };
  },
});

export const markFailed = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    error: v.string(),
  },
  returns: v.object({
    projectId: v.id("projects"),
    status: projectStatus,
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.status === "ready" || project.status === "transcribing") {
      return { projectId: project._id, status: project.status };
    }
    const error = args.error.slice(0, 500);
    await ctx.db.patch(project._id, { status: "failed", error });
    return { projectId: project._id, status: "failed" as const };
  },
});

export const listMine = query({
  args: {},
  returns: v.array(projectListItem),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = identity?.subject;
    if (!userId) {
      return [];
    }
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);
    const visible = projects.filter((project) => project.deletedAt === undefined).slice(0, 50);
    const items = [];
    for (const project of visible) {
      const renders = await ctx.db
        .query("renders")
        .withIndex("by_project", (q) => q.eq("projectId", project._id))
        .take(8);
      const templateId = templateIdFromTimeline(project.timeline);
      items.push({
        _id: project._id,
        _creationTime: project._creationTime,
        title: project.title,
        status: project.status,
        hasThumbnail: typeof project.thumbKey === "string" && project.thumbKey.length > 0,
        hasExport: renders.some((render) => render.status === "done"),
        ...(project.durationMs === undefined ? {} : { durationMs: project.durationMs }),
        ...(templateId === null ? {} : { templateId }),
        ...(project.status === "failed" ? { error: humanFailureReason(project.error) } : {}),
      });
    }
    return items;
  },
});

export const usageMine = query({
  args: {
    dayStartMs: v.number(),
  },
  returns: v.object({
    projectsCreatedToday: v.number(),
    projectLimit: v.number(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = identity?.subject;
    if (!userId) {
      return {
        projectsCreatedToday: 0,
        projectLimit: MAX_PROJECTS_PER_USER_PER_DAY,
      };
    }
    const projects = await ctx.db
      .query("projects")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);
    return {
      projectsCreatedToday: projectsCreatedOnDay(
        projects.map((project) => project._creationTime),
        args.dayStartMs,
      ),
      projectLimit: MAX_PROJECTS_PER_USER_PER_DAY,
    };
  },
});

export const getMine = query({
  args: {
    projectId: v.string(),
  },
  returns: v.union(
    v.object({
      _id: v.id("projects"),
      _creationTime: v.number(),
      title: v.string(),
      status: projectStatus,
      sourceKey: v.string(),
      error: v.union(v.string(), v.null()),
      durationMs: v.union(v.number(), v.null()),
      width: v.union(v.number(), v.null()),
      height: v.union(v.number(), v.null()),
      fps: v.union(v.number(), v.null()),
      language: v.union(v.string(), v.null()),
      timeline: v.any(),
      schemaVersion: v.number(),
      revision: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const userId = identity?.subject;
    if (!userId) {
      return null;
    }
    const normalizedId = ctx.db.normalizeId("projects", args.projectId);
    if (!normalizedId) {
      return null;
    }
    const project = ownedProject(await ctx.db.get(normalizedId), userId);
    if (!project) {
      return null;
    }
    return {
      _id: project._id,
      _creationTime: project._creationTime,
      title: project.title,
      status: project.status,
      sourceKey: project.sourceKey,
      error: project.error ?? null,
      durationMs: project.durationMs ?? null,
      width: project.width ?? null,
      height: project.height ?? null,
      fps: project.fps ?? null,
      language: project.language ?? null,
      timeline: project.timeline ?? null,
      schemaVersion: project.schemaVersion,
      revision: project.revision ?? 0,
    };
  },
});

export const saveTimeline = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    expectedRevision: v.number(),
    timeline: v.any(),
  },
  returns: v.union(
    v.object({ status: v.literal("saved"), revision: v.number() }),
    v.object({ status: v.literal("conflict"), currentRevision: v.number() }),
    v.object({ status: v.literal("not_found") }),
    v.object({ status: v.literal("not_ready") }),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      return { status: "not_found" as const };
    }
    if (project.status !== "ready") {
      return { status: "not_ready" as const };
    }
    const currentRevision = project.revision ?? 0;
    if (args.expectedRevision !== currentRevision) {
      return { status: "conflict" as const, currentRevision };
    }
    const parsed = Timeline.safeParse(args.timeline);
    if (!parsed.success) {
      throw new ConvexError({
        code: "invalid_timeline",
        message: "Timeline payload failed validation",
      });
    }
    const nextRevision = currentRevision + 1;
    await ctx.db.patch(project._id, {
      timeline: parsed.data,
      schemaVersion: parsed.data.schemaVersion,
      revision: nextRevision,
    });
    return { status: "saved" as const, revision: nextRevision };
  },
});

function assertVideoMetadata(input: {
  width: number;
  height: number;
  fps: number;
  durationMs: number;
}) {
  if (
    !Number.isInteger(input.width) ||
    input.width <= 0 ||
    !Number.isInteger(input.height) ||
    input.height <= 0
  ) {
    throw new ConvexError({ code: "invalid_metadata", message: "Video dimensions are invalid" });
  }
  if (!Number.isInteger(input.fps) || input.fps < 24 || input.fps > 60) {
    throw new ConvexError({
      code: "invalid_metadata",
      message: "Video frame rate must be between 24 and 60",
    });
  }
  if (!Number.isInteger(input.durationMs) || input.durationMs <= 0) {
    throw new ConvexError({ code: "invalid_metadata", message: "Video duration is invalid" });
  }
}

function ownedProject<T extends { userId: string; deletedAt?: number }>(
  project: T | null,
  userId: string,
): T | null {
  if (
    !project ||
    !authorizeOwnedProject({ userId: project.userId, deletedAt: project.deletedAt }, userId).ok
  ) {
    return null;
  }
  return project;
}

export const renameForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    title: v.string(),
  },
  returns: v.object({
    projectId: v.id("projects"),
    title: v.string(),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const title = args.title.trim();
    if (title.length < 1 || title.length > 80) {
      throw new ConvexError({
        code: "invalid_title",
        message: "Title must be 1 to 80 characters",
      });
    }
    const project = await ctx.db.get(args.projectId);
    if (!authorizeRename(project, args.userId).ok) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    await ctx.db.patch(args.projectId, { title });
    return { projectId: args.projectId, title };
  },
});

export const getDeletePlanForServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.union(
    v.object({
      renderOutputs: v.array(
        v.object({
          bucket: v.string(),
          key: v.string(),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = await ctx.db.get(args.projectId);
    if (!project || !authorizeDelete(project, args.userId).ok) {
      return null;
    }
    const renders = await ctx.db
      .query("renders")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .take(20);
    const renderOutputs = [];
    for (const render of renders) {
      if (render.outputKey && render.remotionBucket) {
        renderOutputs.push({ bucket: render.remotionBucket, key: render.outputKey });
      }
    }
    return { renderOutputs };
  },
});

export const deleteForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
  },
  returns: v.object({
    projectId: v.id("projects"),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = await ctx.db.get(args.projectId);
    if (!authorizeDelete(project, args.userId).ok || !project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    const transcripts = await ctx.db
      .query("transcripts")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .take(20);
    for (const transcript of transcripts) {
      await ctx.db.delete(transcript._id);
    }
    const renders = await ctx.db
      .query("renders")
      .withIndex("by_project", (q) => q.eq("projectId", project._id))
      .take(20);
    for (const render of renders) {
      await ctx.db.delete(render._id);
    }
    // Keep the project row so the daily project counter is not refunded.
    await ctx.db.patch(project._id, { deletedAt: Date.now(), error: undefined });
    return { projectId: project._id };
  },
});

export const prepareRetryUploadForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    extension: v.union(v.literal("mp4"), v.literal("mov")),
    sourceBytes: v.number(),
  },
  returns: v.object({
    projectId: v.id("projects"),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.status !== "created" && project.status !== "uploaded") {
      throw new ConvexError({
        code: "conflict",
        message: "This project is not waiting for an upload",
      });
    }
    if (!Number.isInteger(args.sourceBytes) || args.sourceBytes <= 0) {
      throw new ConvexError({ code: "invalid_body", message: "Video must be 200 MB or smaller." });
    }
    const sourceKey = sourceObjectKey(args.userId, args.projectId, args.extension);
    await ctx.db.patch(project._id, {
      sourceKey,
      sourceBytes: args.sourceBytes,
      status: "created",
      error: undefined,
    });
    return { projectId: project._id };
  },
});

export const setThumbForServer = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    durationMs: v.optional(v.number()),
  },
  returns: v.object({
    projectId: v.id("projects"),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = ownedProject(await ctx.db.get(args.projectId), args.userId);
    if (!project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    const thumbKey = thumbObjectKey(args.userId, project._id);
    const patch: { thumbKey: string; durationMs?: number } = { thumbKey };
    if (
      project.durationMs === undefined &&
      args.durationMs !== undefined &&
      Number.isInteger(args.durationMs) &&
      args.durationMs > 0 &&
      args.durationMs <= ABSOLUTE_MAX_DURATION_MS
    ) {
      patch.durationMs = args.durationMs;
    }
    await ctx.db.patch(project._id, patch);
    return { projectId: project._id };
  },
});

export const thumbKeysForServer = query({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectIds: v.array(v.string()),
  },
  returns: v.array(
    v.object({
      projectId: v.id("projects"),
      thumbKey: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const keys = [];
    for (const rawId of args.projectIds.slice(0, 50)) {
      const projectId = ctx.db.normalizeId("projects", rawId);
      if (!projectId) {
        continue;
      }
      const project = ownedProject(await ctx.db.get(projectId), args.userId);
      if (!project || !project.thumbKey) {
        continue;
      }
      let expected = "";
      try {
        expected = thumbObjectKey(args.userId, project._id);
      } catch {
        continue;
      }
      if (project.thumbKey !== expected) {
        continue;
      }
      keys.push({ projectId: project._id, thumbKey: project.thumbKey });
    }
    return keys;
  },
});
