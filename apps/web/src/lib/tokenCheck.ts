/**
 * What a route answers when `verifyIdToken` throws: a bad token is the caller's to fix, anything
 * else is ours and gets logged.
 */

// firebase-admin gives a token it can't read or trust this code, and a failed fetch of Google's
// signing keys too. Only its messages about the token itself name the "ID token".
const ARGUMENT_ERROR = "auth/argument-error";

const TOKEN_FAULT_CODES = new Set<unknown>([
  "auth/id-token-expired",
  "auth/id-token-revoked",
  // The account behind the token, which only a check for revoked tokens (or the emulator) looks up
  "auth/user-disabled",
  "auth/user-not-found",
]);

/** Whether `verifyIdToken` failed because of the token it was given, not because of the server. */
export function isTokenFault(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code } = error as { code?: unknown };
  if (code === ARGUMENT_ERROR) return error.message.includes("ID token");
  return TOKEN_FAULT_CODES.has(code);
}

/**
 * The status and message for a failed token check. `route` starts the log line, as in the route's
 * other logs.
 */
export function tokenCheckFailure(
  route: string,
  error: unknown,
): { status: 401 | 503; message: string } {
  if (isTokenFault(error)) return { status: 401, message: "Invalid authentication token" };

  const { code } = (error ?? {}) as { code?: unknown };
  const problem =
    code === ARGUMENT_ERROR
      ? "could not fetch Google's signing keys"
      : "could not check the sign-in token";
  // The code only: a message can quote part of the token
  console.error(`${route}: ${problem}`, { code });
  return {
    status: 503,
    message: "We couldn't check your sign-in. Please wait a moment and try again.",
  };
}
