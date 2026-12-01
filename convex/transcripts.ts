import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { projectStatus } from "./projects";
import { requireServerSecret } from "./serverSecret";
import { Timeline } from "../lib/timeline/schema";

const transcriptStatus = v.union(
  v.literal("queued"),
  v.literal("processing"),
  v.literal("completed"),
  v.literal("failed"),
);

const jobState = v.object({
  projectId: v.id("projects"),
  userId: v.string(),
  projectStatus,
  projectJobId: v.union(v.string(), v.null()),
  transcriptStatus,
  sourceKey: v.string(),
  width: v.union(v.number(), v.null()),
  height: v.union(v.number(), v.null()),
  fps: v.union(v.number(), v.null()),
  durationMs: v.union(v.number(), v.null()),
});

const commitResult = v.object({
  ignored: v.boolean(),
  status: projectStatus,
});

export const getJobForServer = query({
  args: {
    serverSecret: v.string(),
    providerJobId: v.string(),
  },
  returns: v.union(jobState, v.null()),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const transcript = await ctx.db
      .query("transcripts")
      .withIndex("by_provider_job", (q) => q.eq("providerJobId", args.providerJobId))
      .unique();
    if (!transcript) {
      return null;
    }
    const project = await ctx.db.get(transcript.projectId);
    if (!project) {
      return null;
    }
    return {
      projectId: project._id,
      userId: project.userId,
      projectStatus: project.status,
      projectJobId: project.providerJobId ?? null,
      transcriptStatus: transcript.status,
      sourceKey: project.sourceKey,
      width: project.width ?? null,
      height: project.height ?? null,
      fps: project.fps ?? null,
      durationMs: project.durationMs ?? null,
    };
  },
});

export const claimTranscription = mutation({
  args: {
    serverSecret: v.string(),
    userId: v.string(),
    projectId: v.id("projects"),
    providerJobId: v.string(),
    model: v.string(),
    from: v.union(v.literal("uploaded"), v.literal("failed")),
  },
  returns: v.object({
    projectId: v.id("projects"),
    status: v.literal("transcribing"),
  }),
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const project = await ctx.db.get(args.projectId);
    if (!project || project.userId !== args.userId || project.deletedAt !== undefined) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.status === "transcribing" || project.status === "ready") {
      throw new ConvexError({
        code: "conflict",
        message: "Transcription has already started",
      });
    }
    if (project.status !== args.from) {
      throw new ConvexError({
        code: "conflict",
        message: "This project cannot start transcription",
      });
    }
    if (
      project.width === undefined ||
      project.height === undefined ||
      project.fps === undefined ||
      project.durationMs === undefined
    ) {
      throw new ConvexError({ code: "invalid_project", message: "Video metadata is missing" });
    }
    await ctx.db.patch(project._id, {
      status: "transcribing",
      providerJobId: args.providerJobId,
      error: undefined,
    });
    await ctx.db.insert("transcripts", {
      projectId: project._id,
      provider: "assemblyai",
      model: args.model,
      providerJobId: args.providerJobId,
      status: "processing",
    });
    return { projectId: project._id, status: "transcribing" as const };
  },
});

export const commitTranscript = mutation({
  args: {
    serverSecret: v.string(),
    providerJobId: v.string(),
    outcome: v.union(v.literal("completed"), v.literal("error")),
    raw: v.any(),
    audioSeconds: v.union(v.number(), v.null()),
    language: v.union(v.string(), v.null()),
    model: v.union(v.string(), v.null()),
    timeline: v.any(),
    error: v.union(v.string(), v.null()),
  },
  returns: commitResult,
  handler: async (ctx, args) => {
    requireServerSecret(args.serverSecret);
    const transcript = await ctx.db
      .query("transcripts")
      .withIndex("by_provider_job", (q) => q.eq("providerJobId", args.providerJobId))
      .unique();
    if (!transcript) {
      throw new ConvexError({ code: "not_found", message: "Transcript job not found" });
    }
    const project = await ctx.db.get(transcript.projectId);
    if (!project) {
      throw new ConvexError({ code: "not_found", message: "Project not found" });
    }
    if (project.deletedAt !== undefined) {
      return { ignored: true as const, status: project.status };
    }
    if (
      transcript.status === "completed" ||
      project.status === "ready" ||
      project.providerJobId !== args.providerJobId
    ) {
      return { ignored: true as const, status: project.status };
    }

    const audioPatch = args.audioSeconds === null ? {} : { audioSeconds: args.audioSeconds };
    const fail = async (message: string) => {
      await ctx.db.patch(transcript._id, {
        status: "failed",
        raw: args.raw,
        error: message,
        ...audioPatch,
      });
      await ctx.db.patch(project._id, {
        status: "failed",
        error: message,
        ...audioPatch,
      });
      return { ignored: false as const, status: "failed" as const };
    };

    if (args.outcome !== "completed") {
      return fail((args.error ?? "Transcription failed").slice(0, 500));
    }

    const parsed = Timeline.safeParse(args.timeline);
    const captions =
      parsed.success
        ? parsed.data.tracks.find((track) => track.type === "captions")
        : undefined;
    if (!parsed.success || !captions || captions.type !== "captions") {
      return fail("The transcript could not be turned into a timeline");
    }

    await ctx.db.patch(transcript._id, {
      status: "completed",
      raw: args.raw,
      words: captions.words,
      error: undefined,
      ...(args.language === null ? {} : { language: args.language }),
      ...(args.model === null ? {} : { model: args.model }),
      ...audioPatch,
    });
    await ctx.db.patch(project._id, {
      status: "ready",
      timeline: parsed.data,
      schemaVersion: parsed.data.schemaVersion,
      durationMs: parsed.data.durationMs,
      width: parsed.data.width,
      height: parsed.data.height,
      fps: parsed.data.fps,
      error: undefined,
      ...(args.language === null ? {} : { language: args.language }),
      ...audioPatch,
    });
    return { ignored: false as const, status: "ready" as const };
  },
});
