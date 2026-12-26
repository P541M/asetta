import { randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

/**
 * The server-only `calendarLinks/{uid}` record for a student's private calendar subscription.
 * The token is stored as is (unlike the email confirm token) because the student can view their
 * link again; once built, the doc also holds `file` and `builtAt`.
 */

const FILE_NAME_PATTERN = /^([A-Za-z0-9_-]{43})\.ics$/;

export const calendarLinkPath = (uid: string): string => `calendarLinks/${uid}`;

export const newCalendarToken = (): string => randomBytes(32).toString("base64url");

export function calendarTokenFromFileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = FILE_NAME_PATTERN.exec(value);
  return match ? match[1] : null;
}

export function calendarLinkUrl(appUrl: string, token: string): string {
  return `${appUrl}/api/calendar/${token}.ics`;
}

/** Reads only the token field so an almost-1 MB cached file isn't fetched unnecessarily. */
export async function getCalendarToken(db: Firestore, uid: string): Promise<string | null> {
  const [snap] = await db.getAll(db.doc(calendarLinkPath(uid)), { fieldMask: ["token"] });
  if (!snap.exists) return null;
  const token: unknown = snap.get("token");
  return typeof token === "string" ? token : null;
}

/**
 * Turns the calendar link on, returning the existing token if one is already stored so two tabs
 * don't break each other. Returns null when the user doc is gone.
 */
export async function createCalendarToken(db: Firestore, uid: string): Promise<string | null> {
  const linkRef = db.doc(calendarLinkPath(uid));
  const userRef = db.doc(`users/${uid}`);
  return db.runTransaction(async (transaction) => {
    const [[linkSnap], userSnap] = await Promise.all([
      transaction.getAll(linkRef, { fieldMask: ["token"] }),
      transaction.get(userRef),
    ]);
    // A session still open elsewhere after the account was deleted must not recreate a record
    if (!userSnap.exists) return null;
    if (linkSnap.exists) {
      const existing: unknown = linkSnap.get("token");
      if (typeof existing === "string") return existing;
    }
    const token = newCalendarToken();
    transaction.set(linkRef, { token });
    return token;
  });
}

/**
 * Replaces the calendar link with a fresh token, dropping any cached file with the old token.
 * Returns null when the user doc is gone.
 */
export async function replaceCalendarToken(db: Firestore, uid: string): Promise<string | null> {
  const linkRef = db.doc(calendarLinkPath(uid));
  const userRef = db.doc(`users/${uid}`);
  return db.runTransaction(async (transaction) => {
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists) return null;
    const token = newCalendarToken();
    // Overwrite without merge so the old cached file goes with the old token
    transaction.set(linkRef, { token });
    return token;
  });
}

export async function removeCalendarLink(db: Firestore, uid: string): Promise<void> {
  await db.doc(calendarLinkPath(uid)).delete();
}
