import { describe, expect, it } from "vitest";
import { envSchema, publicEnvSchema } from "@/lib/env";

const validEnv = {
  APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_example",
  CLERK_SECRET_KEY: "sk_test_example",
  CONVEX_DEPLOYMENT: "dev:example-123",
  NEXT_PUBLIC_CONVEX_URL: "https://example.convex.cloud",
  CLERK_JWT_ISSUER_DOMAIN: "https://example.clerk.accounts.dev",
  INTERNAL_API_SECRET: "secret",
  AWS_REGION: "ap-south-1",
  AWS_ACCESS_KEY_ID: "AKIAexample",
  AWS_SECRET_ACCESS_KEY: "secret",
  S3_UPLOADS_BUCKET: "captioner-uploads-example",
  REMOTION_AWS_REGION: "ap-south-1",
  REMOTION_AWS_ACCESS_KEY_ID: "AKIAexample",
  REMOTION_AWS_SECRET_ACCESS_KEY: "secret",
  REMOTION_FUNCTION_NAME: "remotion-render-4-0-547",
  REMOTION_SERVE_URL: "https://example.s3.amazonaws.com/sites/captioner/index.html",
  REMOTION_WEBHOOK_SECRET: "secret",
  ASSEMBLYAI_API_KEY: "secret",
  ASSEMBLYAI_WEBHOOK_SECRET: "secret",
};

describe("envSchema", () => {
  it("accepts every .env.example key when the values are filled in", () => {
    expect(envSchema.parse(validEnv)).toMatchObject(validEnv);
  });

  it("rejects a missing key", () => {
    const { APP_URL, ...rest } = validEnv;
    void APP_URL;
    expect(envSchema.safeParse(rest).success).toBe(false);
  });

  it("rejects an invalid URL", () => {
    expect(
      envSchema.safeParse({ ...validEnv, APP_URL: "not-a-url" }).success,
    ).toBe(false);
  });

  it("accepts an empty Remotion site URL before the site is deployed", () => {
    expect(
      envSchema.parse({ ...validEnv, REMOTION_SERVE_URL: "" }).REMOTION_SERVE_URL,
    ).toBe("");
  });

  it("does not require Dodo keys", () => {
    const parsed = envSchema.parse(validEnv);
    expect(parsed.DODO_API_KEY).toBeUndefined();
    expect(parsed.DODO_WEBHOOK_SECRET).toBeUndefined();
    expect(parsed.DODO_PRODUCT_CREATOR).toBeUndefined();
    expect(parsed.DODO_PRODUCT_PRO).toBeUndefined();
    expect(parsed.DODO_PRODUCT_PACK20).toBeUndefined();
  });

  it("requires AWS_REGION and REMOTION_AWS_REGION to match", () => {
    expect(
      envSchema.safeParse({ ...validEnv, REMOTION_AWS_REGION: "us-east-1" })
        .success,
    ).toBe(false);
  });
});

describe("publicEnvSchema", () => {
  it("accepts the public keys on their own", () => {
    const publicEnv = {
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
        validEnv.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      NEXT_PUBLIC_CONVEX_URL: validEnv.NEXT_PUBLIC_CONVEX_URL,
    };
    expect(publicEnvSchema.parse(publicEnv)).toEqual(publicEnv);
  });
});
