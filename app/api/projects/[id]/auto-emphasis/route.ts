import { randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { recordEvent } from "@/lib/analytics/record";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { runEmphasis } from "@/lib/emphasis/chain";
import { transcriptHash } from "@/lib/emphasis/pick";
import { getInternalApiSecret } from "@/lib/env";
import { resolveTemplate } from "@/remotion/resolveTemplate";
import { checkDailyAutoEmphasisLimit, utcDayStartMs } from "@/lib/limits";
import { Timeline } from "@/lib/timeline/schema";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const limited = await enforceRateLimit("projects:auto-emphasis", userId);
  if (limited) {
    return limited;
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  const serverSecret = getInternalApiSecret();

  let project: {
    status: string;
    timeline: unknown;
  } | null;

  try {
    project = await fetchQuery(api.projects.getForRenderServer, {
      serverSecret,
      userId,
      projectId,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("ArgumentValidationError")
    ) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("emphasis_failed", "Could not load project", 500);
  }

  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (project.status !== "ready") {
    return jsonError(
      "conflict",
      "Project must be ready before running auto emphasis",
      409,
    );
  }

  const parsed = Timeline.safeParse(project.timeline);
  const captionTrack = parsed.success
    ? parsed.data.tracks.find((track) => track.type === "captions")
    : undefined;
  if (!parsed.success || !captionTrack || captionTrack.type !== "captions") {
    return jsonError("invalid_timeline", "Saved timeline is invalid", 409);
  }

  const usage = await fetchQuery(api.events.getDailyUsageForUser, {
    serverSecret,
    userId,
    dayStartMs: utcDayStartMs(),
  });
  const limitCheck = checkDailyAutoEmphasisLimit(usage.autoEmphasisToday);
  if (!limitCheck.ok) {
    return jsonError(limitCheck.code, limitCheck.message, 429);
  }

  let amount: "off" | "light" | "balanced" | "heavy" =
    captionTrack.emphasis?.amount ?? "balanced";
  let repick = false;
  try {
    const body: unknown = await _request.json();
    if (body && typeof body === "object") {
      if (
        "amount" in body &&
        (body.amount === "off" ||
          body.amount === "light" ||
          body.amount === "balanced" ||
          body.amount === "heavy")
      ) {
        amount = body.amount;
      }
      if ("repick" in body && body.repick === true) {
        repick = true;
      }
    }
  } catch {
    amount = captionTrack.emphasis?.amount ?? "balanced";
  }

  try {
    resolveTemplate(captionTrack.templateId);
  } catch {
    return jsonError("invalid_timeline", "Unknown template", 409);
  }

  const currentHash = transcriptHash(captionTrack.words);
  if (
    !repick &&
    captionTrack.emphasis &&
    captionTrack.emphasis.hash === currentHash &&
    captionTrack.emphasis.amount === amount
  ) {
    return jsonOk({
      importantIds: captionTrack.words
        .filter((word) => word.important)
        .map((word) => word.id),
      emphasis: captionTrack.emphasis,
    });
  }

  const chargeKey = `emphasis:${randomUUID()}`;
  const charged = await fetchMutation(api.billing.chargeEmphasisRepick, {
    serverSecret,
    userId,
    idempotencyKey: chargeKey,
  });
  if (!charged.ok) {
    return jsonError(charged.code, charged.message, 402);
  }

  let result;
  try {
    result = await runEmphasis(captionTrack, amount, { force: repick });
  } catch {
    try {
      await fetchMutation(api.billing.refundEmphasisRepick, {
        serverSecret,
        userId,
        idempotencyKey: chargeKey,
      });
    } catch {
      // The refund key can be retried. Do not log the request.
    }
    return jsonError("emphasis_failed", "Could not re-pick emphasis", 500);
  }

  await recordEvent({
    name: "auto_emphasis_run",
    userId,
    props: {
      method: result.source,
      pickCount: result.importantIds.length,
      fallback: result.fallbackChain.length > 0,
    },
  });

  return jsonOk({
    importantIds: result.importantIds,
    emphasis: {
      source: result.source,
      ...(result.provider ? { provider: result.provider } : {}),
      ...(result.model ? { model: result.model } : {}),
      hash: result.hash,
      at: Date.now(),
      amount,
      ...(result.fallbackChain.length > 0
        ? { fallbackChain: result.fallbackChain }
        : {}),
    },
  });
}
