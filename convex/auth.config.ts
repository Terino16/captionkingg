import type { AuthConfig } from "convex/server";

// Convex evaluates this file in its own runtime, so it cannot import lib/env.ts.
// Set CLERK_JWT_ISSUER_DOMAIN with `npx convex env set`.
const issuerDomain = process.env.CLERK_JWT_ISSUER_DOMAIN;

if (!issuerDomain) {
  throw new Error(
    "CLERK_JWT_ISSUER_DOMAIN is not set in the Convex environment",
  );
}

export default {
  providers: [
    {
      domain: issuerDomain,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
