import type {
  WebhookErrorPayload,
  WebhookPayload,
  WebhookSuccessPayload,
  WebhookTimeoutPayload,
} from "@remotion/lambda/client";

export type RenderWebhookOutcome =
  | {
      kind: "done";
      remotionRenderId: string;
      bucketName: string;
      outputKey: string | null;
      renderMs: number | null;
      costUsd: number | null;
    }
  | {
      kind: "failed";
      remotionRenderId: string;
      bucketName: string;
      error: string;
    };

export function extractOutputKey(input: {
  outKey?: string | null;
  outputFile?: string | null;
  outputUrl?: string | null;
  bucketName: string;
}): string | null {
  if (input.outKey && input.outKey.trim().length > 0) {
    return input.outKey.replace(/^\/+/, "");
  }
  const candidate = input.outputFile ?? input.outputUrl;
  if (!candidate) {
    return null;
  }
  try {
    const url = new URL(candidate);
    let path = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const bucketPrefix = `${input.bucketName}/`;
    if (path.startsWith(bucketPrefix)) {
      path = path.slice(bucketPrefix.length);
    }
    return path.length > 0 ? path : null;
  } catch {
    return null;
  }
}

export function handleSuccessWebhook(
  payload: Pick<
    WebhookSuccessPayload,
    "renderId" | "bucketName" | "outputFile" | "outputUrl" | "timeToFinish" | "costs"
  >,
): RenderWebhookOutcome {
  const outputKey = extractOutputKey({
    outputFile: payload.outputFile,
    outputUrl: payload.outputUrl,
    bucketName: payload.bucketName,
  });
  const renderMs =
    typeof payload.timeToFinish === "number" && Number.isFinite(payload.timeToFinish)
      ? Math.max(0, Math.round(payload.timeToFinish))
      : null;
  const costUsd =
    typeof payload.costs?.estimatedCost === "number" &&
    Number.isFinite(payload.costs.estimatedCost)
      ? payload.costs.estimatedCost
      : null;

  return {
    kind: "done",
    remotionRenderId: payload.renderId,
    bucketName: payload.bucketName,
    outputKey,
    renderMs,
    costUsd,
  };
}

export function handleErrorWebhook(
  payload: Pick<WebhookErrorPayload, "renderId" | "bucketName" | "errors">,
): RenderWebhookOutcome {
  const firstMessage = payload.errors
    .map((err) => err.message)
    .find((message) => message.trim().length > 0);
  return {
    kind: "failed",
    remotionRenderId: payload.renderId,
    bucketName: payload.bucketName,
    error: (firstMessage ?? "Render failed on Lambda").slice(0, 500),
  };
}

export function handleTimeoutWebhook(
  payload: Pick<WebhookTimeoutPayload, "renderId" | "bucketName">,
): RenderWebhookOutcome {
  return {
    kind: "failed",
    remotionRenderId: payload.renderId,
    bucketName: payload.bucketName,
    error: "Render timed out on Lambda",
  };
}

export function normalizeWebhookPayload(
  payload: WebhookPayload,
): RenderWebhookOutcome {
  if (payload.type === "success") {
    return handleSuccessWebhook(payload);
  }
  if (payload.type === "timeout") {
    return handleTimeoutWebhook(payload);
  }
  return handleErrorWebhook(payload);
}
