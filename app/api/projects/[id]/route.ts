import { auth } from "@clerk/nextjs/server";
import { fetchMutation, fetchQuery } from "convex/nextjs";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { convexErrorMessage, isInvalidConvexId } from "@/lib/api/convexError";
import { jsonError, jsonOk } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rateLimit";
import { getInternalApiSecret } from "@/lib/env";
import { deleteProjectStorage } from "@/lib/projects/deleteStorage";
import { projectTitleSchema } from "@/lib/projects/title";
import { projectStoragePrefix } from "@/lib/uploads/request";

const renameBody = z.object({
  title: projectTitleSchema,
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }
  const limited = await enforceRateLimit("projects:rename", userId);
  if (limited) {
    return limited;
  }
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_body", "Request body must be JSON", 400);
  }
  const parsed = renameBody.safeParse(body);
  if (!parsed.success) {
    return jsonError("invalid_body", parsed.error.issues[0]?.message ?? "Enter a title", 400);
  }
  try {
    const renamed = await fetchMutation(api.projects.renameForServer, {
      serverSecret: getInternalApiSecret(),
      userId,
      projectId: id as Id<"projects">,
      title: parsed.data.title,
    });
    return jsonOk({ projectId: renamed.projectId, title: renamed.title });
  } catch (error) {
    if (isInvalidConvexId(error) || convexErrorMessage(error) === "Project not found") {
      return jsonError("not_found", "Project not found", 404);
    }
    if (convexErrorMessage(error) === "Title must be 1 to 80 characters") {
      return jsonError("invalid_body", "Title must be 80 characters or fewer", 400);
    }
    return jsonError("rename_failed", "Could not rename the project", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return jsonError("unauthorized", "Sign in required", 401);
  }
  const limited = await enforceRateLimit("projects:delete", userId);
  if (limited) {
    return limited;
  }
  const { id } = await context.params;
  const projectId = id as Id<"projects">;
  const serverSecret = getInternalApiSecret();
  let plan: { renderOutputs: { bucket: string; key: string }[] } | null;
  try {
    plan = await fetchQuery(api.projects.getDeletePlanForServer, {
      serverSecret,
      userId,
      projectId,
    });
  } catch (error) {
    if (isInvalidConvexId(error)) {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("delete_failed", "Could not delete the project. Nothing was removed.", 500);
  }
  if (!plan) {
    return jsonError("not_found", "Project not found", 404);
  }
  try {
    await deleteProjectStorage({
      prefix: projectStoragePrefix(userId, id),
      renderOutputs: plan.renderOutputs,
    });
  } catch {
    // The library row is still removed below. Stored files follow the bucket lifecycle.
  }
  try {
    await fetchMutation(api.projects.deleteForServer, {
      serverSecret,
      userId,
      projectId,
    });
  } catch (error) {
    if (isInvalidConvexId(error) || convexErrorMessage(error) === "Project not found") {
      return jsonError("not_found", "Project not found", 404);
    }
    return jsonError("delete_failed", "Could not delete the project", 500);
  }
  return jsonOk({ projectId: id });
}
