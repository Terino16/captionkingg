import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { jsonError, jsonOk } from "@/lib/api/http";
import { createDownloadUrl } from "@/lib/aws/s3";
import { getInternalApiSecret } from "@/lib/env";

const SOURCE_URL_TTL_MS = 2 * 60 * 60 * 1000;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }

  const { id } = await context.params;
  const projectId = id as Id<"projects">;

  let project: {
    status: string;
    sourceKey: string;
  } | null;
  try {
    project = await fetchQuery(api.projects.getForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("ArgumentValidationError")) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("source_url_failed", "Could not load project", 500);
  }

  if (!project) {
    return jsonError("not_found", "Project not found", 404);
  }
  if (!project.sourceKey || project.sourceKey === "pending") {
    return jsonError("conflict", "Source video is not available yet", 409);
  }

  try {
    const url = await createDownloadUrl(project.sourceKey);
    return jsonOk({
      url,
      expiresAt: Date.now() + SOURCE_URL_TTL_MS,
    });
  } catch {
    return jsonError("source_url_failed", "Could not sign source video URL", 502);
  }
}
