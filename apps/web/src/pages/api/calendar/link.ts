import type { NextApiRequest, NextApiResponse } from "next";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import {
  calendarLinkUrl,
  createCalendarToken,
  getCalendarToken,
  removeCalendarLink,
  replaceCalendarToken,
} from "../../../lib/calendarLink";
import { getAdmin } from "../../../lib/firebase-admin";
import { tokenCheckFailure } from "../../../lib/tokenCheck";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://app.asetta.me";
const ALLOWED_METHODS = "GET, POST, PUT, DELETE";

// Nothing is read from the body: the uid comes from the sign-in token
export const config = { api: { bodyParser: false } };

/**
 * Signed-in management for a student's private calendar subscription link: read (GET), turn on
 * (POST), replace (PUT) or turn off (DELETE).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");

  if (
    req.method !== "GET" &&
    req.method !== "POST" &&
    req.method !== "PUT" &&
    req.method !== "DELETE"
  ) {
    res.setHeader("Allow", ALLOWED_METHODS);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  let uid: string;
  let adminApp;
  try {
    adminApp = await getAdmin();
    ({ uid } = await getAuth(adminApp).verifyIdToken(authHeader.slice(7)));
  } catch (error) {
    const { status, message } = tokenCheckFailure("Calendar link", error);
    return res.status(status).json({ error: message });
  }

  const db = getFirestore(adminApp);
  try {
    if (req.method === "GET") {
      const token = await getCalendarToken(db, uid);
      return res.status(200).json({ url: token ? calendarLinkUrl(APP_URL, token) : null });
    }
    if (req.method === "POST") {
      const token = await createCalendarToken(db, uid);
      if (!token) return res.status(409).json({ error: "Account not found" });
      return res.status(200).json({ url: calendarLinkUrl(APP_URL, token) });
    }
    if (req.method === "PUT") {
      const token = await replaceCalendarToken(db, uid);
      if (!token) return res.status(409).json({ error: "Account not found" });
      return res.status(200).json({ url: calendarLinkUrl(APP_URL, token) });
    }
    await removeCalendarLink(db, uid);
    return res.status(200).json({ url: null });
  } catch (error) {
    const { code } = (error ?? {}) as { code?: unknown };
    // Code only: an error message could quote the token
    console.error("Calendar link: request failed", { uid, method: req.method, code });
    return res.status(500).json({ error: "Could not update the calendar link" });
  }
}
