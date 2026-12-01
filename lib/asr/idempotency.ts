export type TranscriptJobSnapshot = {
  transcriptStatus: "queued" | "processing" | "completed" | "failed";
  projectStatus: "created" | "uploading" | "uploaded" | "transcribing" | "ready" | "failed";
  projectJobId: string | null;
};

/**
 * Ignore a job that already produced a transcript, and ignore a webhook
 * for a job the project has since replaced.
 */
export function shouldIgnoreTranscriptJob(
  job: TranscriptJobSnapshot | null,
  providerJobId: string,
): boolean {
  if (!job) {
    return false;
  }
  if (job.projectJobId !== providerJobId) {
    return true;
  }
  if (job.transcriptStatus === "completed" || job.projectStatus === "ready") {
    return true;
  }
  return false;
}
