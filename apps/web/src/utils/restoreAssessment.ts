import type { DocumentData } from "firebase/firestore";

// The fields `firestore.rules` accepts from a client for an assessment
const RESTORABLE = [
  "courseName",
  "assignmentName",
  "dueDate",
  "dueTime",
  "weight",
  "isBonus",
  "bestOf",
  "status",
  "notes",
  "mark",
  "createdAt",
  "updatedAt",
] as const;

/**
 * A deleted assessment's doc as a client may write it back to undo the delete: every field the
 * student sees, as it was. What only the server writes (the file it came from) stays out, and the
 * review flag and outline date wording come back only when the flag was set, since the rules take
 * nothing else.
 */
export function restorableAssessment(data: DocumentData): DocumentData {
  const kept = Object.fromEntries(
    RESTORABLE.filter((key) => key in data).map((key) => [key, data[key]]),
  );
  if (data.needsReview !== true) return kept;
  return {
    ...kept,
    needsReview: true,
    ...(typeof data.dateAsWritten === "string" ? { dateAsWritten: data.dateAsWritten } : {}),
  };
}
