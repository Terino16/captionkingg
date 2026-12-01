export function isLocalAppUrl(appUrl: string): boolean {
  const hostname = new URL(appUrl).hostname;
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

export function assemblyWebhookUrl(appUrl: string): string {
  const base = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;
  return new URL("api/webhooks/assemblyai", base).toString();
}

/**
 * Production registers an AssemblyAI webhook.
 * Localhost cannot receive that callback, so transcription is completed by polling.
 * The poll is a development fallback, not the production design.
 */
export function transcriptionDelivery(appUrl: string):
  | { mode: "webhook"; webhookUrl: string }
  | { mode: "poll" } {
  if (isLocalAppUrl(appUrl)) {
    return { mode: "poll" };
  }
  return { mode: "webhook", webhookUrl: assemblyWebhookUrl(appUrl) };
}
