import { ConvexError } from "convex/values";

export function requireServerSecret(secret: string): void {
  const expected = process.env.INTERNAL_API_SECRET;
  if (!expected || !sameSecret(secret, expected)) {
    throw new ConvexError({ code: "unauthorized", message: "Unauthorized" });
  }
}

function sameSecret(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}
