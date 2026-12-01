import { z } from "zod";
import { Timeline } from "../lib/timeline/schema";
import { isTemplateId } from "./resolveTemplate";

export const captionedVideoSchema = z.object({
  template: z.string().refine(isTemplateId, { message: "Unknown template" }),
  timeline: Timeline,
  watermark: z.boolean().optional(),
  canvasColor: z.string().optional(),
  outputWidth: z.number().int().positive().optional(),
  outputHeight: z.number().int().positive().optional(),
});

export type CaptionedVideoProps = z.input<typeof captionedVideoSchema>;
