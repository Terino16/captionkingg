import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AsrWebhookEvent } from "@/lib/asr/Provider";

export const ASSEMBLYAI_WEBHOOK_HEADER = "X-AssemblyAI-Webhook-Secret";

const webhookPayload = z.object({
  transcript_id: z.string().min(1),
  status: z.enum(["completed", "error"]),
});

export function secretsMatch(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  if (providedBytes.length !== expectedBytes.length) {
    if (providedBytes.length > 0) {
      timingSafeEqual(providedBytes, providedBytes);
    }
    return false;
  }
  return timingSafeEqual(providedBytes, expectedBytes);
}

export function authorizeWebhookHeader(
  header: string | null,
  secret: string,
): boolean {
  if (!header) {
    return false;
  }
  return secretsMatch(header, secret);
}

export function parseWebhookPayload(body: unknown): AsrWebhookEvent {
  const parsed = webhookPayload.parse(body);
  return { jobId: parsed.transcript_id, status: parsed.status };
}
