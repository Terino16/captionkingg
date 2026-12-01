import { z } from "zod";

export const videoMetadata = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().int().positive(),
  fps: z.number().int().min(24).max(60),
});

export type VideoMetadata = z.infer<typeof videoMetadata>;

export const confirmUploadBody = z.object({
  metadata: videoMetadata.optional(),
});

export type ConfirmUploadBody = z.infer<typeof confirmUploadBody>;
