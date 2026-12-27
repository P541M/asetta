import { MAX_FILES_PER_DAY, MAX_FILES_PER_UPLOAD } from "./constants";

/**
 * The per-account upload quota, server side: at most `MAX_FILES_PER_DAY` files per UTC day.
 * The count lives in the server-only `uploadUsage/{uid}_{YYYY-MM-DD}` doc. The upload route claims
 * a request's files in a transaction before any extraction, and refunds the ones extraction never
 * ran on (an unreadable PDF, a file Gemini refused for its own quota or rate limit).
 */

/** The UTC day a file counts toward, YYYY-MM-DD. */
export const uploadUsageDay = (now: Date): string => now.toISOString().slice(0, 10);

/** One doc per user per UTC day, so a new day starts from zero with nothing to reset. */
export const uploadUsagePath = (uid: string, now: Date): string =>
  `uploadUsage/${uid}_${uploadUsageDay(now)}`;

/** Seconds until the next UTC midnight, when the count starts over (the 429's `retryAfter`). */
export const secondsUntilUtcMidnight = (now: Date): number => {
  const nextDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((nextDay - now.getTime()) / 1000);
};

/** The files already counted today, from the stored doc: 0 with no doc or no usable count. */
export const filesUsedFromData = (data: Record<string, unknown> | undefined): number => {
  const files = data?.files;
  return typeof files === "number" && Number.isFinite(files) && files > 0 ? Math.floor(files) : 0;
};

export type UploadClaim =
  /** `used` is the day's new count, to store. */
  { allowed: true; used: number } | { allowed: false; remaining: number };

/**
 * How many files the upload still has to send, this request's included, as the browser says. A
 * missing or odd count means this request is all of it. It can only make the limit stricter.
 */
export const filesLeftInUpload = (value: string | undefined, inRequest: number): number => {
  const count = Number(value);
  return Number.isInteger(count) && count > inRequest && count <= MAX_FILES_PER_UPLOAD
    ? count
    : inRequest;
};

/**
 * All of an upload's files, or none: the request is refused when the files the upload has left
 * don't all fit in the day's limit, and the student picks which ones to send (`uploadLimitMessage`
 * says how many still fit). A partial run would pick for them.
 */
export const claimUploadFiles = (
  used: number,
  requested: number,
  filesLeft = requested,
): UploadClaim => {
  const remaining = Math.max(0, MAX_FILES_PER_DAY - used);
  return filesLeft <= remaining
    ? { allowed: true, used: used + requested }
    : { allowed: false, remaining };
};

/** The 429's message, shown under the upload form (the limit modal says the same). */
export const uploadLimitMessage = (remaining: number): string =>
  remaining === 0
    ? `You've uploaded ${MAX_FILES_PER_DAY} files today, the daily limit. You can upload more after midnight UTC.`
    : `You can upload ${remaining} more ${remaining === 1 ? "file" : "files"} today (the limit is ${MAX_FILES_PER_DAY} a day). Choose ${remaining} or fewer and try again.`;
