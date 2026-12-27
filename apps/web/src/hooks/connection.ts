/** How long the server may stay silent before the app calls it out of reach. Firestore's own limit. */
export const OUT_OF_REACH_MS = 10_000;

/**
 * Resolves once the server can't be reached: at once offline, else on "offline" or after the
 * limit. Never after `signal` aborts.
 */
export function whenOutOfReach(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return new Promise(() => {});
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    const cleanUp = () => {
      clearTimeout(timer);
      if (typeof window !== "undefined") {
        window.removeEventListener("offline", done);
      }
      signal.removeEventListener("abort", cleanUp);
    };

    const done = () => {
      cleanUp();
      resolve();
    };

    const timer = setTimeout(done, OUT_OF_REACH_MS);
    if (typeof window !== "undefined") {
      window.addEventListener("offline", done);
    }
    signal.addEventListener("abort", cleanUp, { once: true });
  });
}

/**
 * The server's answer, or a rejection with Firestore's code for a server out of reach once the
 * limit passes. Asks the request, not navigator.onLine, which can be wrong both ways. What was
 * sent may still arrive.
 */
export function answerInTime<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error("No answer from the server"), { code: "unavailable" })),
      OUT_OF_REACH_MS,
    );
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}
