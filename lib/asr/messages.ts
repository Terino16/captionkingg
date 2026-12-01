const URL_PATTERN = /https?:\/\/\S+/g;

export function safeProviderMessage(
  error: unknown,
  secrets: readonly string[] = [],
): string {
  let message =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : "Transcription failed";
  for (const secret of secrets) {
    if (secret.length > 0) {
      message = message.split(secret).join("[redacted]");
    }
  }
  message = message.replace(URL_PATTERN, "[url]").replace(/\s+/g, " ").trim();
  if (message.length === 0) {
    return "Transcription failed";
  }
  return message.slice(0, 240);
}

export function logTranscribedSeconds(input: {
  seconds: number;
  jobId: string;
  words: number;
  lines: number;
}): void {
  const seconds = Math.round(input.seconds * 1000) / 1000;
  console.info(
    `Seconds transcribed: ${seconds} job=${input.jobId} words=${input.words} lines=${input.lines}`,
  );
}
