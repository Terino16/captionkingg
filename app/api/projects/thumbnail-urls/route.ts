import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import { createDownloadUrl } from "@/lib/aws/s3";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { THUMB_URL_EXPIRES_SECONDS } from "@/lib/projects/thumbnail";

const bodySchema = z.object({
  projectIds: z.array(z.string().min(1).max(128)).max(50),
});

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }
  const limited = await enforceRateLimit("projects:thumbnail-urls", userId);
  if (limited) {
    return limited;
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_body", "Request body must be JSON", 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("invalid_body", "Could not load thumbnails", 400);
  }
  try {
    const rows = await fetchQuery(api.projects.thumbKeysForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectIds: parsed.data.projectIds,
    });
    const urls: Record<string, string> = {};
    for (const row of rows) {
      urls[row.projectId] = await createDownloadUrl(row.thumbKey, THUMB_URL_EXPIRES_SECONDS);
    }
    return jsonOk({ urls });
  } catch {
    return jsonError("thumbnail_failed", "Could not load thumbnails", 500);
  }
}
