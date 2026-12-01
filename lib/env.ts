import { z } from "zod";
import { parseEmphasisModelChain, type EmphasisModel } from "./emphasis/models";

const nonEmpty = z.string().min(1);

const envObject = z.object({
  APP_URL: z.url(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: nonEmpty,
  CLERK_SECRET_KEY: nonEmpty,
  CONVEX_DEPLOYMENT: nonEmpty,
  NEXT_PUBLIC_CONVEX_URL: z.url(),
  CLERK_JWT_ISSUER_DOMAIN: z.url(),
  INTERNAL_API_SECRET: nonEmpty,
  AWS_REGION: nonEmpty,
  AWS_ACCESS_KEY_ID: nonEmpty,
  AWS_SECRET_ACCESS_KEY: nonEmpty,
  S3_UPLOADS_BUCKET: nonEmpty,
  REMOTION_AWS_REGION: nonEmpty,
  REMOTION_AWS_ACCESS_KEY_ID: nonEmpty,
  REMOTION_AWS_SECRET_ACCESS_KEY: nonEmpty,
  REMOTION_FUNCTION_NAME: nonEmpty,
  REMOTION_SERVE_URL: z.union([z.literal(""), z.url()]),
  REMOTION_WEBHOOK_SECRET: nonEmpty,
  ASSEMBLYAI_API_KEY: nonEmpty,
  ASSEMBLYAI_WEBHOOK_SECRET: nonEmpty,
  DODO_API_KEY: z.string().optional(),
  DODO_WEBHOOK_SECRET: z.string().optional(),
  DODO_PRODUCT_CREATOR: z.string().optional(),
  DODO_PRODUCT_PRO: z.string().optional(),
  DODO_PRODUCT_PACK20: z.string().optional(),
});

export const envSchema = envObject.superRefine((value, ctx) => {
  if (value.AWS_REGION !== value.REMOTION_AWS_REGION) {
    ctx.addIssue({
      code: "custom",
      message: "AWS_REGION and REMOTION_AWS_REGION must match",
      path: ["REMOTION_AWS_REGION"],
    });
  }
});

export const publicEnvSchema = envObject.pick({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: true,
  NEXT_PUBLIC_CONVEX_URL: true,
});

export type Env = z.infer<typeof envSchema>;
export type PublicEnv = z.infer<typeof publicEnvSchema>;

function readEnvSource(): Record<keyof z.infer<typeof envObject>, string | undefined> {
  return {
    APP_URL: process.env.APP_URL,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
    CONVEX_DEPLOYMENT: process.env.CONVEX_DEPLOYMENT,
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
    CLERK_JWT_ISSUER_DOMAIN: process.env.CLERK_JWT_ISSUER_DOMAIN,
    INTERNAL_API_SECRET: process.env.INTERNAL_API_SECRET,
    AWS_REGION: process.env.AWS_REGION,
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
    S3_UPLOADS_BUCKET: process.env.S3_UPLOADS_BUCKET,
    REMOTION_AWS_REGION: process.env.REMOTION_AWS_REGION,
    REMOTION_AWS_ACCESS_KEY_ID: process.env.REMOTION_AWS_ACCESS_KEY_ID,
    REMOTION_AWS_SECRET_ACCESS_KEY: process.env.REMOTION_AWS_SECRET_ACCESS_KEY,
    REMOTION_FUNCTION_NAME: process.env.REMOTION_FUNCTION_NAME,
    REMOTION_SERVE_URL: process.env.REMOTION_SERVE_URL,
    REMOTION_WEBHOOK_SECRET: process.env.REMOTION_WEBHOOK_SECRET,
    ASSEMBLYAI_API_KEY: process.env.ASSEMBLYAI_API_KEY,
    ASSEMBLYAI_WEBHOOK_SECRET: process.env.ASSEMBLYAI_WEBHOOK_SECRET,
    DODO_API_KEY: process.env.DODO_API_KEY,
    DODO_WEBHOOK_SECRET: process.env.DODO_WEBHOOK_SECRET,
    DODO_PRODUCT_CREATOR: process.env.DODO_PRODUCT_CREATOR,
    DODO_PRODUCT_PRO: process.env.DODO_PRODUCT_PRO,
    DODO_PRODUCT_PACK20: process.env.DODO_PRODUCT_PACK20,
  };
}

export function getEnv(): Env {
  if (typeof window !== "undefined") {
    throw new Error("getEnv() can only be called on the server");
  }
  return envSchema.parse(readEnvSource());
}

const awsEnvSchema = envObject.pick({
  AWS_REGION: true,
  AWS_ACCESS_KEY_ID: true,
  AWS_SECRET_ACCESS_KEY: true,
  S3_UPLOADS_BUCKET: true,
});

export type AwsEnv = z.infer<typeof awsEnvSchema>;

export function getAwsEnv(): AwsEnv {
  if (typeof window !== "undefined") {
    throw new Error("getAwsEnv() can only be called on the server");
  }
  const source = readEnvSource();
  return awsEnvSchema.parse({
    AWS_REGION: source.AWS_REGION,
    AWS_ACCESS_KEY_ID: source.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: source.AWS_SECRET_ACCESS_KEY,
    S3_UPLOADS_BUCKET: source.S3_UPLOADS_BUCKET,
  });
}

const asrEnvSchema = envObject.pick({
  APP_URL: true,
  ASSEMBLYAI_API_KEY: true,
  ASSEMBLYAI_WEBHOOK_SECRET: true,
});

export type AsrEnv = z.infer<typeof asrEnvSchema>;

export function getAsrEnv(): AsrEnv {
  if (typeof window !== "undefined") {
    throw new Error("getAsrEnv() can only be called on the server");
  }
  const source = readEnvSource();
  return asrEnvSchema.parse({
    APP_URL: source.APP_URL,
    ASSEMBLYAI_API_KEY: source.ASSEMBLYAI_API_KEY,
    ASSEMBLYAI_WEBHOOK_SECRET: source.ASSEMBLYAI_WEBHOOK_SECRET,
  });
}

export function getInternalApiSecret(): string {
  if (typeof window !== "undefined") {
    throw new Error("getInternalApiSecret() can only be called on the server");
  }
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    throw new Error("INTERNAL_API_SECRET is not set");
  }
  return secret;
}

const remotionEnvSchema = envObject.pick({
  REMOTION_AWS_REGION: true,
  REMOTION_AWS_ACCESS_KEY_ID: true,
  REMOTION_AWS_SECRET_ACCESS_KEY: true,
  REMOTION_FUNCTION_NAME: true,
}).extend({
  REMOTION_SERVE_URL: z.url(),
});

export type RemotionEnv = z.infer<typeof remotionEnvSchema>;

export function getRemotionEnv(): RemotionEnv {
  if (typeof window !== "undefined") {
    throw new Error("getRemotionEnv() can only be called on the server");
  }
  const source = readEnvSource();
  return remotionEnvSchema.parse({
    REMOTION_AWS_REGION: source.REMOTION_AWS_REGION,
    REMOTION_AWS_ACCESS_KEY_ID: source.REMOTION_AWS_ACCESS_KEY_ID,
    REMOTION_AWS_SECRET_ACCESS_KEY: source.REMOTION_AWS_SECRET_ACCESS_KEY,
    REMOTION_FUNCTION_NAME: source.REMOTION_FUNCTION_NAME,
    REMOTION_SERVE_URL: source.REMOTION_SERVE_URL,
  });
}

const remotionAwsCredentialsSchema = envObject.pick({
  REMOTION_AWS_REGION: true,
  REMOTION_AWS_ACCESS_KEY_ID: true,
  REMOTION_AWS_SECRET_ACCESS_KEY: true,
});

export type RemotionAwsCredentials = z.infer<typeof remotionAwsCredentialsSchema>;

export function getRemotionAwsCredentials(): RemotionAwsCredentials {
  if (typeof window !== "undefined") {
    throw new Error("getRemotionAwsCredentials() can only be called on the server");
  }
  const source = readEnvSource();
  return remotionAwsCredentialsSchema.parse({
    REMOTION_AWS_REGION: source.REMOTION_AWS_REGION,
    REMOTION_AWS_ACCESS_KEY_ID: source.REMOTION_AWS_ACCESS_KEY_ID,
    REMOTION_AWS_SECRET_ACCESS_KEY: source.REMOTION_AWS_SECRET_ACCESS_KEY,
  });
}

export function getRemotionWebhookSecret(): string {
  if (typeof window !== "undefined") {
    throw new Error("getRemotionWebhookSecret() can only be called on the server");
  }
  const secret = process.env.REMOTION_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("REMOTION_WEBHOOK_SECRET is not set");
  }
  return secret;
}

export function getOptionalAppUrl(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("getOptionalAppUrl() can only be called on the server");
  }
  const parsed = z.url().safeParse(process.env.APP_URL);
  return parsed.success ? parsed.data : null;
}

export function getAdminUserIds(): Set<string> {
  if (typeof window !== "undefined") {
    throw new Error("getAdminUserIds() can only be called on the server");
  }
  const raw = process.env.ADMIN_USER_IDS ?? "";
  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  return new Set(ids);
}

export function getAnthropicApiKey(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("getAnthropicApiKey() can only be called on the server");
  }
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function getOpenAiApiKey(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("getOpenAiApiKey() can only be called on the server");
  }
  const key = process.env.OPENAI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function getEmphasisModelChain(): EmphasisModel[] {
  if (typeof window !== "undefined") {
    throw new Error("getEmphasisModelChain() can only be called on the server");
  }
  return parseEmphasisModelChain(process.env.EMPHASIS_MODEL_CHAIN);
}

export type DodoConfig = {
  apiKey: string | null;
  webhookSecret: string | null;
  productCreator: string | null;
  productPro: string | null;
  productPack20: string | null;
};

export function getDodoConfig(): DodoConfig {
  if (typeof window !== "undefined") {
    throw new Error("getDodoConfig() can only be called on the server");
  }
  return {
    apiKey: emptyToNull(process.env.DODO_API_KEY),
    webhookSecret: emptyToNull(process.env.DODO_WEBHOOK_SECRET),
    productCreator: emptyToNull(process.env.DODO_PRODUCT_CREATOR),
    productPro: emptyToNull(process.env.DODO_PRODUCT_PRO),
    productPack20: emptyToNull(process.env.DODO_PRODUCT_PACK20),
  };
}

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
  });
}
