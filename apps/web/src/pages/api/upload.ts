import type { NextApiRequest, NextApiResponse } from "next";
import type { Fields, Files } from "formidable";
import { getAdmin } from "../../lib/firebase-admin";
import { tokenCheckFailure } from "../../lib/tokenCheck";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { newAssessments, uploadSummary } from "../../lib/upload/alreadyThere";
import { courseBreakdown } from "../../lib/upload/extract";
import {
  moveCheckData,
  movedAssessments,
  type SavedOutline,
  type SemesterAssessment,
} from "../../lib/upload/moved";
import {
  formField,
  formFiles,
  isPayloadTooLargeError,
  isTooManyFilesError,
  parseForm,
  removeTempFiles,
} from "../../lib/upload/form";
import { parseLocalDate } from "../../lib/upload/normalize";
import { processFiles } from "../../lib/upload/processFiles";
import {
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_BYTES,
  MAX_TOTAL_UPLOAD_BYTES,
  RETRY_AFTER_SECONDS,
  formatBytes,
} from "../../lib/upload/constants";
import {
  claimUploadFiles,
  filesLeftInUpload,
  filesUsedFromData,
  secondsUntilUtcMidnight,
  uploadLimitMessage,
  uploadUsageDay,
  uploadUsagePath,
} from "../../lib/upload/quota";
import type { ExtractionResult, UnreadFile } from "../../types/upload";
import { isValidDocId } from "../../utils/validation";

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  // Authenticate from the headers before reading the body, so an unauthenticated upload is never
  // parsed or written to disk.
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, error: "Authentication required" });
  }

  let userId: string | undefined;
  const tempFiles: string[] = [];
  try {
    const adminApp = await getAdmin();
    try {
      userId = (await getAuth(adminApp).verifyIdToken(authHeader.slice(7))).uid;
    } catch (error) {
      const { status, message } = tokenCheckFailure("Upload", error);
      return res.status(status).json({ success: false, error: message });
    }

    let fields: Fields;
    let files: Files;
    try {
      ({ fields, files } = await parseForm(req, tempFiles));
    } catch (error: unknown) {
      if (isTooManyFilesError(error)) {
        return res.status(413).json({
          success: false,
          error: "TOO_MANY_FILES",
          message: `Please upload at most ${MAX_FILES_PER_UPLOAD} files at a time.`,
        });
      }
      if (isPayloadTooLargeError(error)) {
        return res.status(413).json({
          success: false,
          error: "PAYLOAD_TOO_LARGE",
          message: `Files must be under ${formatBytes(MAX_FILE_BYTES)} each and ${formatBytes(
            MAX_TOTAL_UPLOAD_BYTES,
          )} per upload.`,
        });
      }
      // The size and count limits above are the client's mistakes; anything else is worth a log.
      console.error("Upload: could not parse the form", { uid: userId, error });
      return res.status(400).json({
        success: false,
        error: "We couldn't read that upload. Please make sure you're sending PDF files.",
      });
    }

    const semesterId = formField(fields, "semesterId");
    if (!semesterId) {
      return res.status(400).json({ success: false, error: "Semester ID is required" });
    }
    // It goes into a Firestore path, so it must be exactly one segment.
    if (!isValidDocId(semesterId)) {
      return res.status(400).json({ success: false, error: "Invalid semester ID" });
    }

    // The uploader's local today dates any assessment flagged for review. The server's own clock
    // only knows the UTC day, which is the wrong day for much of the world.
    const localDate = parseLocalDate(formField(fields, "localDate"), new Date());
    if (!localDate) {
      return res.status(400).json({
        success: false,
        error: "Please refresh the page and upload again.",
      });
    }

    const adminDb = getFirestore(adminApp);
    const semesterRef = adminDb.doc(`users/${userId}/semesters/${semesterId}`);
    const semesterDoc = await semesterRef.get();
    if (!semesterDoc.exists) {
      return res.status(400).json({ success: false, error: "Semester not found" });
    }

    const uploadedFiles = formFiles(files);
    if (uploadedFiles.length === 0) {
      return res.status(400).json({ success: false, error: "No valid files were uploaded" });
    }

    // The day's limit, claimed in a transaction before any extraction so overlapping
    // requests can't both pass it: all of this request's files, or none when the upload's files
    // don't all fit. Files extraction never runs on are refunded below.
    const now = new Date();
    const usageRef = adminDb.doc(uploadUsagePath(userId, now));
    const filesLeft = filesLeftInUpload(formField(fields, "filesLeft"), uploadedFiles.length);
    const claim = await adminDb.runTransaction(async (transaction) => {
      const used = filesUsedFromData((await transaction.get(usageRef)).data());
      const outcome = claimUploadFiles(used, uploadedFiles.length, filesLeft);
      if (outcome.allowed) {
        transaction.set(usageRef, {
          uid: userId,
          day: uploadUsageDay(now),
          files: outcome.used,
          updatedAt: new Date(),
        });
      }
      return outcome;
    });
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

    const processingStartTime = Date.now();
    const assessmentsRef = adminDb.collection(
      `users/${userId}/semesters/${semesterId}/assessments`,
    );
    const outlines: SavedOutline[] = [];
    const {
      processedFiles,
      unread,
      countedFiles,
      quotaFiles,
      rateLimitedFiles,
      unansweredFiles,
      alreadyThere,
      saved,
    } = await processFiles(uploadedFiles, {
      uid: userId,
      localDate,
      // A transaction, because the same outline can be saving from another file or request
      save: async (file, assessments) => {
        const outline = await adminDb.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(
            assessmentsRef.select(
              "courseName",
              "assignmentName",
              "dueDate",
              "dueTime",
              "needsReview",
            ),
          );
          const semester = snapshot.docs.map((doc): SemesterAssessment => ({
            ...doc.data(),
            id: doc.id,
          }));
          const added = newAssessments(assessments, semester).map((assessment) => ({
            id: assessmentsRef.doc().id,
            assessment,
          }));
          for (const { id, assessment } of added) {
            transaction.set(assessmentsRef.doc(id), {
              ...assessment,
              createdAt: new Date(),
              sourceFile: file.originalFilename || "unknown.pdf",
            });
          }
          return { semester, added };
        });
        outlines.push({ ...outline, found: assessments });
        return outline.added.map(({ assessment }) => assessment);
      },
    });

    // An unreadable PDF never reached Gemini, and a file Gemini gave no answer for got nothing (the
    // rate-limit notice retries the same files): neither counts.
    const unusedFiles = uploadedFiles.length - countedFiles;
    if (unusedFiles > 0) {
      try {
        await usageRef.update({ files: FieldValue.increment(-unusedFiles), updatedAt: new Date() });
      } catch (error) {
        console.error("Upload: could not return unused files to the daily limit", {
          uid: userId,
          error,
        });
      }
    }

    const unreadFiles: UnreadFile[] = unread.map(({ file, reason }) => ({
      name: file.originalFilename || "unknown.pdf",
      reason,
    }));
    // A refusal's own message covers the files worth trying again
    const unreadable = unreadFiles.filter(({ reason }) => reason !== "try_again");

    if (quotaFiles > 0 && processedFiles === 0) {
      return res.status(429).json({
        success: false,
        error: "DAILY_QUOTA_EXCEEDED",
        message:
          "We've read all the outlines we can today. The limit resets at midnight Pacific time. Please try again tomorrow.",
        quotaType: "daily",
        unreadFiles: unreadable,
      });
    }

    if (rateLimitedFiles > 0 && processedFiles === 0) {
      return res.status(429).json({
        success: false,
        error: "RATE_LIMITED",
        message:
          "Our servers are currently busy processing requests. Please wait 1-2 minutes and try again.",
        retryAfter: RETRY_AFTER_SECONDS,
        quotaType: "temporary",
        unreadFiles: unreadable,
      });
    }

    if (unansweredFiles > 0 && processedFiles === 0) {
      return res.status(503).json({
        success: false,
        error: "EXTRACTION_UNAVAILABLE",
        message:
          "We couldn't read your outlines, so nothing was added. Please try again later, or add your assessments by hand.",
        unreadFiles: unreadable,
      });
    }

    const processingTime = Math.round((Date.now() - processingStartTime) / 1000);
    const data: ExtractionResult = {
      processedFiles,
      totalAssessments: saved.length,
      alreadyThere,
      datesToCheck: saved.filter(({ needsReview }) => needsReview).length,
      courseBreakdown: courseBreakdown(saved),
      processingTime,
      moves: movedAssessments(outlines),
    };

    return res.status(200).json({
      success: true,
      message: uploadSummary(data),
      data,
      unreadFiles,
      outlines: outlines.map(moveCheckData),
    });
  } catch (error) {
    console.error("Upload: request failed", { uid: userId, error });
    return res.status(500).json({
      success: false,
      error: "Processing error occurred",
    });
  } finally {
    await removeTempFiles(tempFiles);
  }
}
