import { fetchMutation } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import {
  sanitizeEventProps,
  type AnalyticsEventName,
} from "@/lib/analytics/costs";
import { getInternalApiSecret } from "@/lib/env";

export async function recordEvent(input: {
  name: AnalyticsEventName;
  userId: string;
  props?: Record<string, unknown>;
}): Promise<void> {
  try {
    await fetchMutation(api.events.record, {
      serverSecret: getInternalApiSecret(),
      name: input.name,
      userId: input.userId,
      props: sanitizeEventProps(input.props ?? {}),
    });
  } catch {
    // Analytics recording never fails a user-facing operation.
  }
}
