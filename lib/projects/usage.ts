/**
 * Daily project limits count every project row created that day, including
 * rows that were later soft-deleted. Delete must not refund the counter.
 */
export function projectsCreatedOnDay(
  createdAtMs: readonly number[],
  dayStartMs: number,
): number {
  if (!Number.isFinite(dayStartMs)) {
    return 0;
  }
  return createdAtMs.filter((createdAt) => Number.isFinite(createdAt) && createdAt >= dayStartMs)
    .length;
}
