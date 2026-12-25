import { ConvexError } from "convex/values";

export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID"
  | "CONFLICT"
  | "RATE_LIMITED";

/** An error whose message is safe and useful to show to the user. */
export function appError(code: AppErrorCode, message: string) {
  return new ConvexError({ code, message });
}
