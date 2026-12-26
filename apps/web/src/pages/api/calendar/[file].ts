import type { NextApiRequest, NextApiResponse } from "next";
import { getFirestore } from "firebase-admin/firestore";
import { calendarFile } from "../../../lib/calendarFeed";
import { calendarTokenFromFileName } from "../../../lib/calendarLink";
import { getAdmin } from "../../../lib/firebase-admin";

const ALLOWED_METHODS = "GET, HEAD";

function notFound(res: NextApiResponse) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(404).send("Not found");
}

/**
 * Public ICS subscription endpoint: `/api/calendar/<token>.ics`.
 * The token itself is the credential, so every response disables caching and indexing and keeps
 * malformed, unknown and turned-off tokens indistinguishable.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", ALLOWED_METHODS);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(405).send("Method not allowed");
  }

  const token = calendarTokenFromFileName(req.query.file);
  if (!token) return notFound(res);

  try {
    const adminApp = await getAdmin();
    const file = await calendarFile(getFirestore(adminApp), token, new Date());
    if (file === null) return notFound(res);

    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    return req.method === "HEAD" ? res.status(200).end() : res.status(200).send(file);
  } catch (error) {
    const { code } = (error ?? {}) as { code?: unknown };
    // Code only: an error message could quote the token
    console.error("Calendar feed: could not answer", { code });
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(503).send("Try again later");
  }
}
