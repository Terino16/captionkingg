import { appRouterWebhook } from "@remotion/lambda/client";
import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { recordEvent } from "@/lib/analytics/record";
import { getInternalApiSecret, getRemotionWebhookSecret } from "@/lib/env";
import {
  handleErrorWebhook,
  handleSuccessWebhook,
  handleTimeoutWebhook,
} from "@/lib/renders/webhook";

export async function POST(request: Request): Promise<Response> {
  const handler = appRouterWebhook({
    secret: getRemotionWebhookSecret(),
    onSuccess: async (payload) => {
      const outcome = handleSuccessWebhook(payload);
      if (outcome.kind !== "done") {
        return;
      }
      const marked = await fetchMutation(api.renders.markDone, {
        serverSecret: getInternalApiSecret(),
        remotionRenderId: outcome.remotionRenderId,
        outputKey: outcome.outputKey,
        renderMs: outcome.renderMs,
        costUsd: outcome.costUsd,
        outputSizeBytes: null,
      });
      if (!marked.ignored && marked.userId) {
        await recordEvent({
          name: "export_done",
          userId: marked.userId,
          props: {
            ...(marked.projectId ? { projectId: marked.projectId } : {}),
            ...(outcome.renderMs !== null ? { renderMs: outcome.renderMs } : {}),
            ...(outcome.costUsd !== null ? { costUsd: outcome.costUsd } : {}),
          },
        });
      }
    },
    onError: async (payload) => {
      const outcome = handleErrorWebhook(payload);
      if (outcome.kind !== "failed") {
        return;
      }
      const marked = await fetchMutation(api.renders.markFailed, {
        serverSecret: getInternalApiSecret(),
        remotionRenderId: outcome.remotionRenderId,
        error: outcome.error,
      });
      await refundFailedRender(marked.renderId, outcome.error);
      if (!marked.ignored && marked.userId) {
        await recordEvent({
          name: "export_failed",
          userId: marked.userId,
          props: {
            ...(marked.projectId ? { projectId: marked.projectId } : {}),
            errorCode: "lambda_error",
          },
        });
      }
    },
    onTimeout: async (payload) => {
      const outcome = handleTimeoutWebhook(payload);
      if (outcome.kind !== "failed") {
        return;
      }
      const marked = await fetchMutation(api.renders.markFailed, {
        serverSecret: getInternalApiSecret(),
        remotionRenderId: outcome.remotionRenderId,
        error: outcome.error,
      });
      await refundFailedRender(marked.renderId, outcome.error);
      if (!marked.ignored && marked.userId) {
        await recordEvent({
          name: "export_failed",
          userId: marked.userId,
          props: {
            ...(marked.projectId ? { projectId: marked.projectId } : {}),
            errorCode: "lambda_timeout",
          },
        });
      }
    },
  });

  return handler(request);
}

async function refundFailedRender(
  renderId: Id<"renders"> | null,
  error: string,
): Promise<void> {
  if (!renderId) {
    return;
  }
  try {
    await fetchMutation(api.billing.refundExportCredits, {
      serverSecret: getInternalApiSecret(),
      renderId,
      error,
    });
  } catch {
    // Idempotent refund can be retried by the next webhook delivery.
  }
}
