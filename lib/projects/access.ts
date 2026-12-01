export type OwnedProject = {
  userId: string;
  deletedAt?: number;
};

export type ProjectAccess =
  | { ok: true }
  | { ok: false; code: "not_found" };

/**
 * Rename and delete both use this check. A missing project, a project owned
 * by someone else, and a project that was already deleted all look the same
 * so callers cannot tell those cases apart.
 */
export function authorizeOwnedProject(
  project: OwnedProject | null,
  callerUserId: string,
): ProjectAccess {
  if (!project || project.userId !== callerUserId || project.deletedAt !== undefined) {
    return { ok: false, code: "not_found" };
  }
  return { ok: true };
}

export function authorizeRename(
  project: OwnedProject | null,
  callerUserId: string,
): ProjectAccess {
  return authorizeOwnedProject(project, callerUserId);
}

export function authorizeDelete(
  project: OwnedProject | null,
  callerUserId: string,
): ProjectAccess {
  return authorizeOwnedProject(project, callerUserId);
}
