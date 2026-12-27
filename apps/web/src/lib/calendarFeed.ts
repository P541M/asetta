import type { Firestore } from "firebase-admin/firestore";
import { settleBestOf } from "../utils/bestOf";
import { storedDate } from "../utils/dateUtils";
import { generateCalendarFeed, type FeedEvent } from "../utils/icsGenerator";
import { assessmentFromDoc } from "../utils/semesterAssessments";
import { schoolTimeZoneFromUserDoc } from "../utils/userDoc";
import { calendarLinkPath } from "./calendarLink";
import { dueInstant, resolveTimeZone } from "./reminderSchedule";

export const REUSE_MS = 6 * 60 * 60 * 1000;
/** Under Firestore's 1 MiB document limit, with room for the other fields. */
export const MAX_FILE_BYTES = 1_000_000;

/**
 * Returns the ICS file for `token`, reusing the stored copy while it is under `REUSE_MS` old.
 * Rebuilds from every semester when stale or absent, and returns null if the link is unknown,
 * turned off, replaced, or its account was deleted.
 */
export async function calendarFile(
  db: Firestore,
  token: string,
  now: Date,
): Promise<string | null> {
  const match = await db.collection("calendarLinks").where("token", "==", token).limit(1).get();
  if (match.empty) return null;

  const linkDoc = match.docs[0];
  const uid = linkDoc.id;
  const cachedFile: unknown = linkDoc.get("file");
  const builtAt = storedDate(linkDoc.get("builtAt"));
  if (typeof cachedFile === "string" && builtAt) {
    const age = now.getTime() - builtAt.getTime();
    if (age >= 0 && age < REUSE_MS) return cachedFile;
  }

  const userRef = db.doc(`users/${uid}`);
  const [userDoc, semesters] = await Promise.all([
    userRef.get(),
    userRef.collection("semesters").select().get(),
  ]);
  if (!userDoc.exists) return null;

  const timeZone = resolveTimeZone(userDoc.get("timeZone"));
  const schoolTimeZone = schoolTimeZoneFromUserDoc(userDoc.data());
  const assessmentSnapshots = await Promise.all(
    semesters.docs.map((semester) =>
      semester.ref
        .collection("assessments")
        // Marks, notes and statuses are never in the feed, so never read them
        .select(
          "courseName",
          "assignmentName",
          "dueDate",
          "dueTime",
          "weight",
          "isBonus",
          "bestOf",
          "needsReview",
        )
        .get(),
    ),
  );

  const events: FeedEvent[] = [];
  for (const snapshot of assessmentSnapshots) {
    // Best-of groups are counted per semester
    const settled = settleBestOf(snapshot.docs.map((doc) => assessmentFromDoc(doc.id, doc.data())));
    for (const assessment of settled) {
      if (assessment.needsReview) continue;
      const dueAt = dueInstant(assessment.dueDate, assessment.dueTime, timeZone, schoolTimeZone);
      if (!dueAt) continue;
      events.push({ assessment, dueAt });
    }
  }

  const file = generateCalendarFeed(events, now, MAX_FILE_BYTES);
  const linkRef = db.doc(calendarLinkPath(uid));
  const saved = await db.runTransaction(async (transaction) => {
    const [current] = await transaction.getAll(linkRef, { fieldMask: ["token"] });
    if (!current.exists || current.get("token") !== token) return false;
    // update, never set: a link turned off, replaced or deleted during the build must not come back
    transaction.update(linkRef, { file, builtAt: now });
    return true;
  });

  return saved ? file : null;
}
