import type { ProviderWord } from "@/lib/captions/normalize";

export type AsrStartOptions = {
  languageDetection?: boolean;
  languageCode?: string;
  webhookUrl?: string;
  webhookAuthHeaderName?: string;
  webhookAuthHeaderValue?: string;
};

/**
 * AssemblyAI's webhook body is only the job id and status.
 * Word timestamps arrive from fetchTranscript.
 */
export type AsrWebhookEvent = {
  jobId: string;
  status: "completed" | "error";
};

export type AsrTranscript = {
  jobId: string;
  status: "queued" | "processing" | "completed" | "error";
  language: string | null;
  audioSeconds: number | null;
  model: string;
  words: ProviderWord[];
  error: string | null;
  raw: unknown;
};

export interface AsrProvider {
  start(audioUrl: string, opts: AsrStartOptions): Promise<string>;
  parseWebhook(request: Request): Promise<AsrWebhookEvent>;
  fetchTranscript(jobId: string): Promise<AsrTranscript>;
}
