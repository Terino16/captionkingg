import { jsonError, jsonOk } from "@/lib/api/http";
import { createAssemblyAiProvider } from "@/lib/asr/assemblyai";
import { finishTranscriptJob } from "@/lib/asr/finishTranscript";
import { authorizeWebhookHeader, ASSEMBLYAI_WEBHOOK_HEADER } from "@/lib/asr/webhookAuth";
import { getAsrEnv } from "@/lib/env";

/**
 * Production completion path. A valid call always returns 200 after the result
 * is stored, ignored as a duplicate, or recorded as a failure.
 * A 500 is reserved for a crash before that write, so AssemblyAI retries.
 */
export async function POST(request: Request) {
  const secret = getAsrEnv().ASSEMBLYAI_WEBHOOK_SECRET;
  if (!authorizeWebhookHeader(request.headers.get(ASSEMBLYAI_WEBHOOK_HEADER), secret)) {
    return jsonError("unauthorized", "Invalid webhook signature", 401);
  }

  let jobId = "";
  try {
    const event = await createAssemblyAiProvider().parseWebhook(request);
    jobId = event.jobId;
    await finishTranscriptJob({ jobId: event.jobId, mode: "webhook" });
    return jsonOk({ received: true });
  } catch {
    if (!jobId) {
      return jsonError("invalid_body", "Invalid webhook payload", 400);
    }
    console.error(`AssemblyAI webhook failed job=${jobId}`);
    return jsonError("webhook_failed", "Could not store the transcript", 500);
  }
}
