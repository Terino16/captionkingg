import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getAwsEnv } from "@/lib/env";

const UPLOAD_EXPIRES_SECONDS = 15 * 60;
const DOWNLOAD_EXPIRES_SECONDS = 2 * 60 * 60;

let client: S3Client | undefined;

function s3Client(): S3Client {
  if (!client) {
    const env = getAwsEnv();
    client = new S3Client({
      region: env.AWS_REGION,
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
}

export async function createUploadUrl(input: {
  key: string;
  contentType: string;
  contentLength?: number;
}): Promise<string> {
  const env = getAwsEnv();
  const command = new PutObjectCommand({
    Bucket: env.S3_UPLOADS_BUCKET,
    Key: input.key,
    ContentType: input.contentType,
    ...(input.contentLength === undefined ? {} : { ContentLength: input.contentLength }),
  });
  return getSignedUrl(s3Client(), command, { expiresIn: UPLOAD_EXPIRES_SECONDS });
}

export async function headObject(key: string): Promise<{
  contentLength: number;
  contentType: string;
} | null> {
  try {
    const result = await s3Client().send(
      new HeadObjectCommand({
        Bucket: getAwsEnv().S3_UPLOADS_BUCKET,
        Key: key,
      }),
    );
    if (result.ContentLength === undefined || !result.ContentType) {
      return null;
    }
    return {
      contentLength: result.ContentLength,
      contentType: result.ContentType,
    };
  } catch (error) {
    if (isMissingObject(error)) {
      return null;
    }
    throw error;
  }
}

export async function createDownloadUrl(
  key: string,
  expiresInSeconds: number = DOWNLOAD_EXPIRES_SECONDS,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: getAwsEnv().S3_UPLOADS_BUCKET,
    Key: key,
  });
  return getSignedUrl(s3Client(), command, { expiresIn: expiresInSeconds });
}

export async function deleteUploadsUnderPrefix(prefix: string): Promise<void> {
  if (!prefix.startsWith("u/") || !prefix.endsWith("/") || prefix.includes("..")) {
    throw new Error("Could not delete stored files");
  }
  const bucket = getAwsEnv().S3_UPLOADS_BUCKET;
  let token: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    let listed;
    try {
      listed = await s3Client().send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
    } catch (error) {
      if (isMissingObject(error)) {
        return;
      }
      throw new Error("Could not delete stored files");
    }
    const keys = (listed.Contents ?? [])
      .map((item) => item.Key)
      .filter((key): key is string => typeof key === "string" && key.startsWith(prefix));
    if (keys.length > 0) {
      let deleted;
      try {
        deleted = await s3Client().send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {
              Objects: keys.map((key) => ({ Key: key })),
              Quiet: true,
            },
          }),
        );
      } catch {
        throw new Error("Could not delete stored files");
      }
      if (deleted.Errors && deleted.Errors.length > 0) {
        throw new Error("Could not delete stored files");
      }
    }
    if (!listed.IsTruncated || !listed.NextContinuationToken) {
      return;
    }
    token = listed.NextContinuationToken;
  }
}

export async function deleteUploadsObject(key: string): Promise<void> {
  if (!key.startsWith("u/") || key.includes("..")) {
    throw new Error("Could not delete stored files");
  }
  try {
    await s3Client().send(
      new DeleteObjectCommand({
        Bucket: getAwsEnv().S3_UPLOADS_BUCKET,
        Key: key,
      }),
    );
  } catch (error) {
    if (isMissingObject(error)) {
      return;
    }
    throw new Error("Could not delete stored files");
  }
}

function isMissingObject(error: unknown): boolean {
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
