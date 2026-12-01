export function templateIdFromTimeline(timeline: unknown): string | null {
  if (typeof timeline !== "object" || timeline === null || !("tracks" in timeline)) {
    return null;
  }
  const tracks = timeline.tracks;
  if (!Array.isArray(tracks)) {
    return null;
  }
  for (const track of tracks) {
    if (typeof track !== "object" || track === null) {
      continue;
    }
    if (!("type" in track) || track.type !== "captions") {
      continue;
    }
    if (!("templateId" in track) || typeof track.templateId !== "string") {
      continue;
    }
    const templateId = track.templateId.trim();
    if (templateId.length > 0) {
      return templateId;
    }
  }
  return null;
}
