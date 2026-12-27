import fs from "fs";
import type { NextApiRequest, NextApiResponse } from "next";
import type { Fields, Files } from "formidable";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdmin } from "../../lib/firebase-admin";
import { tokenCheckFailure } from "../../lib/tokenCheck";
import { messageProblem, RETRY_AFTER_SECONDS } from "../../lib/upload/constants";
import {
  formField,
  formFiles,
  formTooLarge,
  parseForm,
  removeTempFiles,
} from "../../lib/upload/form";
import { GeminiError } from "../../lib/upload/gemini";
import { parseLocalDate } from "../../lib/upload/normalize";
import { hasWords, pdfPages } from "../../lib/upload/pdfText";
import { secondsUntilUtcMidnight, uploadLimitMessage } from "../../lib/upload/quota";
import { readMessage, readOutline } from "../../lib/upload/readUpdate";
import { unreadGroups } from "../../lib/upload/unread";
import { claimUploads, refundUploads } from "../../lib/upload/usage";
import type { UnreadReason } from "../../types/upload";
import { MAX_COURSE_NAME_LENGTH } from "../../utils/courseName";
import { isValidDocId } from "../../utils/validation";

export const config = {
  api: {
    bodyParser: false,
  },
};

const UNANSWERED =
  "We couldn't read this just now. Please try again later, or change your assessments by hand.";

/** What a Gemini refusal answers, by why it gave nothing. */
const REFUSALS: Record<GeminiError["reason"], { status: number; body: object }> = {
  DAILY_QUOTA_EXCEEDED: {
    status: 429,
    body: {
      error: "DAILY_QUOTA_EXCEEDED",
      message:
        "We've read all the outlines we can today. The limit resets at midnight Pacific time. Please try again tomorrow.",
      quotaType: "daily",
    },
  },
  RATE_LIMITED: {
    status: 429,
    body: {
      error: "RATE_LIMITED",
      message:
        "Our servers are currently busy processing requests. Please wait 1-2 minutes and try again.",
      retryAfter: RETRY_AFTER_SECONDS,
      quotaType: "temporary",
    },
  },
  UNAVAILABLE: { status: 503, body: { error: "EXTRACTION_UNAVAILABLE", message: UNANSWERED } },
};

/** A PDF's pages, or why it can't be compared. */
async function readPdf(path: string): Promise<(string | null)[] | UnreadReason> {
  try {
    const pages = await pdfPages(fs.readFileSync(path));
    return pages.some((page) => page !== null && hasWords(page)) ? pages : "no_text";
  } catch {
    return "damaged";
  }
}

/**
 * Reads one outline or one pasted message and answers with what it found, for the browser to
 * compare with the course. It saves nothing but the day's count, and neither text is kept or logged.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const refuse = (status: number, error: string) =>
    res.status(status).json({ success: false, error });

  if (req.method !== "POST") return refuse(405, "Method not allowed");

  // Before the body is read, so an unauthenticated request is never parsed or written to disk
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return refuse(401, "Authentication required");
  }

  let userId: string | undefined;
  const tempFiles: string[] = [];
  try {
    const adminApp = await getAdmin();
    try {
      userId = (await getAuth(adminApp).verifyIdToken(authHeader.slice(7))).uid;
    } catch (error) {
      const { status, message } = tokenCheckFailure("Course update", error);
      return refuse(status, message);
    }

    let fields: Fields;
    let files: Files;
    try {
      ({ fields, files } = await parseForm(req, tempFiles));
    } catch (error: unknown) {
      const tooLarge = formTooLarge(error);
      if (tooLarge) return res.status(413).json({ success: false, ...tooLarge });
      console.error("Course update: could not parse the form", { uid: userId, error });
      return refuse(400, "We couldn't read that. Please send a PDF or paste the message.");
    }

    const semesterId = formField(fields, "semesterId");
    if (!semesterId) return refuse(400, "Semester ID is required");
    // It goes into a Firestore path, so it must be exactly one segment.
    if (!isValidDocId(semesterId)) return refuse(400, "Invalid semester ID");
    const localDate = parseLocalDate(formField(fields, "localDate"), new Date());
    if (!localDate) return refuse(400, "Please refresh the page and upload again.");
    const courseName = formField(fields, "courseName");
    if (!courseName || courseName.length > MAX_COURSE_NAME_LENGTH) {
      return refuse(400, "Course is required");
    }

    const uploaded = formFiles(files);
    // A form sends a line break as two characters; the browser counted it as one
    const text = formField(fields, "text")?.replace(/\r\n/g, "\n");
    const isOneSource =
      text === undefined ? uploaded.length === 1 : uploaded.length === 0 && hasWords(text);
    if (!isOneSource) return refuse(400, "Send one outline or one message.");
    const tooLong = text === undefined ? null : messageProblem(text);
    if (tooLong) return refuse(400, tooLong);

    const db = getFirestore(adminApp);
    const semesterPath = `users/${userId}/semesters/${semesterId}`;
    if (!(await db.doc(semesterPath).get()).exists) return refuse(400, "Semester not found");
    const assessmentsRef = db.collection(`${semesterPath}/assessments`);
    if ((await assessmentsRef.where("courseName", "==", courseName).limit(1).get()).empty) {
      return refuse(400, "Course not found");
    }

    // Read before the claim, so a scan or a damaged file never counts
    let pages: (string | null)[] = [];
    if (text === undefined) {
      const read = await readPdf(uploaded[0].filepath);
      if (typeof read === "string") {
        const name = uploaded[0].originalFilename || "unknown.pdf";
        return res.status(422).json({
          success: false,
          error: "UNREADABLE",
          message: unreadGroups([{ name, reason: read }])[0].explanation,
        });
      }
      pages = read;
    }

    const now = new Date();
    const claim = await claimUploads(db, userId, now, 1);
    if (!claim.allowed) {
      const retryAfter = secondsUntilUtcMidnight(now);
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        success: false,
        error: "DAILY_QUOTA_EXCEEDED",
        message: uploadLimitMessage(claim.remaining),
        quotaType: "user",
        remaining: claim.remaining,
        retryAfter,
      });
    }

    // An ID for a found assessment, made without writing anything
    const newId = () => assessmentsRef.doc().id;
    try {
      const data =
        text === undefined
          ? await readOutline(pages, courseName, localDate, newId)
          : await readMessage(text, localDate, newId);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      if (error instanceof GeminiError) {
        await refundUploads(db, userId, now, 1);
        const { status, body } = REFUSALS[error.reason];
        return res.status(status).json({ success: false, ...body });
      }
      // It stays counted, as an upload's does, because Gemini worked on it
      console.error("Course update: could not read it", { uid: userId, error });
      return res
        .status(503)
        .json({ success: false, error: "EXTRACTION_UNAVAILABLE", message: UNANSWERED });
    }
  } catch (error) {
    console.error("Course update: request failed", { uid: userId, error });
    return refuse(500, "Processing error occurred");
  } finally {
    await removeTempFiles(tempFiles);
  }
}
