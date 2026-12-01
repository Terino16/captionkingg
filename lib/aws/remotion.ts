import { DeleteObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  getRenderProgress,
  renderMediaOnLambda,
  type AwsRegion,
  type WebhookOption,
} from "@remotion/lambda/client";
import { isLocalAppUrl } from "@/lib/asr/delivery";
import {
  getOptionalAppUrl,
  getRemotionAwsCredentials,
  getRemotionEnv,
  getRemotionWebhookSecret,
} from "@/lib/env";
import {
  buildRenderInputProps,
  downloadFileName,
} from "@/lib/renders/prepare";
import { extractOutputKey } from "@/lib/renders/webhook";
import type { Timeline } from "@/lib/timeline/schema";

const OUTPUT_PRESIGN_SECONDS = 60 * 60;

let remotionS3Client: S3Client | undefined;

function getRemotionS3Client(): S3Client {
  if (!remotionS3Client) {
    const creds = getRemotionAwsCredentials();
    remotionS3Client = new S3Client({
      region: creds.REMOTION_AWS_REGION,
      credentials: {
        accessKeyId: creds.REMOTION_AWS_ACCESS_KEY_ID,
        secretAccessKey: creds.REMOTION_AWS_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return remotionS3Client;
}

function buildWebhookOption(): WebhookOption {
  const appUrl = getOptionalAppUrl();
  if (!appUrl || isLocalAppUrl(appUrl)) {
    return null;
  }
  const base = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;
  const url = new URL("api/webhooks/remotion", base).toString();
  return {
    url,
    secret: getRemotionWebhookSecret(),
  };
}

export type StartedRender = {
  remotionRenderId: string;
  bucketName: string;
  functionName: string;
};

export async function startRender(input: {
  timeline: Timeline;
  sourceUrl: string;
  projectTitle: string;
  watermark: boolean;
  outputWidth: number;
  outputHeight: number;
}): Promise<StartedRender> {
  const env = getRemotionEnv();
  const inputProps = buildRenderInputProps(input.timeline, input.sourceUrl, {
    watermark: input.watermark,
    outputWidth: input.outputWidth,
    outputHeight: input.outputHeight,
  });
  const width = input.outputWidth;
  const height = input.outputHeight;
  const fileName = downloadFileName(input.projectTitle);
  const webhook = buildWebhookOption();

  const { renderId, bucketName } = await renderMediaOnLambda({
    region: env.REMOTION_AWS_REGION as AwsRegion,
    functionName: env.REMOTION_FUNCTION_NAME,
    serveUrl: env.REMOTION_SERVE_URL,
    composition: "CaptionedVideo",
    inputProps,
    codec: "h264",
    privacy: "private",
    maxRetries: 1,
    forceWidth: width,
    forceHeight: height,
    downloadBehavior: { type: "download", fileName },
    ...(webhook ? { webhook } : {}),
  });

  return {
    remotionRenderId: renderId,
    bucketName,
    functionName: env.REMOTION_FUNCTION_NAME,
  };
}

export type NormalizedRenderProgress = {
  done: boolean;
  progress: number;
  fatalErrorEncountered: boolean;
  error: string | null;
  outputKey: string | null;
  outputSizeBytes: number | null;
  renderMs: number | null;
  costUsd: number | null;
};

export async function getProgress(input: {
  renderId: string;
  bucketName: string;
  functionName: string;
}): Promise<NormalizedRenderProgress> {
  const creds = getRemotionAwsCredentials();
  const raw = await getRenderProgress({
    renderId: input.renderId,
    bucketName: input.bucketName,
    functionName: input.functionName,
    region: creds.REMOTION_AWS_REGION as AwsRegion,
  });

  const firstError = raw.errors
    .map((err) => err.message)
    .find((message) => message.trim().length > 0);
  const outputKey = extractOutputKey({
    outKey: raw.outKey,
    outputFile: raw.outputFile,
    bucketName: input.bucketName,
  });

  return {
    done: raw.done,
    progress: Math.max(0, Math.min(1, raw.overallProgress)),
    fatalErrorEncountered: raw.fatalErrorEncountered,
    error: raw.fatalErrorEncountered
      ? (firstError ?? "Render failed on Lambda").slice(0, 500)
      : null,
    outputKey,
    outputSizeBytes:
      typeof raw.outputSizeInBytes === "number" ? raw.outputSizeInBytes : null,
    renderMs:
      typeof raw.timeToFinish === "number" && Number.isFinite(raw.timeToFinish)
        ? Math.max(0, Math.round(raw.timeToFinish))
        : null,
    costUsd:
      typeof raw.costs?.accruedSoFar === "number" &&
      Number.isFinite(raw.costs.accruedSoFar)
        ? raw.costs.accruedSoFar
        : null,
  };
}

export async function deleteRemotionObject(input: {
  bucket: string;
  key: string;
}): Promise<void> {
  if (!isSafeObjectKey(input.key) || !isSafeBucket(input.bucket)) {
    throw new Error("Could not delete an export file");
  }
  try {
    await getRemotionS3Client().send(
      new DeleteObjectCommand({
        Bucket: input.bucket,
        Key: input.key,
      }),
    );
  } catch (error) {
    if (isMissingRemotionObject(error)) {
      return;
    }
    throw new Error("Could not delete an export file");
  }
}

function isSafeObjectKey(key: string): boolean {
  return key.length > 0 && key.length < 1024 && !key.includes("..") && !key.startsWith("/") && !key.includes("\\");
}

function isSafeBucket(bucket: string): boolean {
  return /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket);
}

function isMissingRemotionObject(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const name = "name" in error ? error.name : undefined;
  const metadata = "$metadata" in error ? error.$metadata : undefined;
  const status =
    typeof metadata === "object" && metadata !== null && "httpStatusCode" in metadata
      ? metadata.httpStatusCode
      : undefined;
  return name === "NotFound" || name === "NoSuchKey" || status === 404;
}

export async function presignOutput(input: {
  bucketName: string;
  outputKey: string;
  fileName: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const safeName = downloadFileName(input.fileName);
  const command = new GetObjectCommand({
    Bucket: input.bucketName,
    Key: input.outputKey,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
  });
  return getSignedUrl(getRemotionS3Client(), command, {
    expiresIn: input.expiresInSeconds ?? OUTPUT_PRESIGN_SECONDS,
  });
}
