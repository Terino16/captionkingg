import { z } from "zod";

export const PROJECT_TITLE_MAX = 80;

export const projectTitleSchema = z
  .string()
  .trim()
  .min(1, "Enter a title")
  .max(PROJECT_TITLE_MAX, "Title must be 80 characters or fewer");

export function titleFromFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const stripped = base.replace(/\.(mp4|mov)$/i, "");
  const cleaned = stripped.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length === 0) {
    return "Untitled";
  }
  return cleaned.slice(0, PROJECT_TITLE_MAX);
}
