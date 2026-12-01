import { ConvexError } from "convex/values";

export function convexErrorMessage(error: unknown): string {
  if (error instanceof ConvexError && isRecord(error.data) && typeof error.data.message === "string") {
    return error.data.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "";
}

export function isInvalidConvexId(error: unknown): boolean {
  return error instanceof Error && error.message.includes("ArgumentValidationError");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
