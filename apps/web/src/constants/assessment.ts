import type { AssessmentStatus } from "../types/assessment";

/**
 * "Completed" here means the assessment no longer needs work (submitted or missed);
 * it drives stats, filtering, and grade math identically across the app.
 */
const COMPLETED_STATUSES: AssessmentStatus[] = ["Submitted", "Missed"];

/**
 * Two statuses from early versions of Asetta. Stored documents keep the old value, so it
 * counts as Submitted wherever a status is read.
 */
const LEGACY_STATUSES: Record<string, AssessmentStatus> = {
  Completed: "Submitted",
  "Under Review": "Submitted",
};

/** A stored status as one of today's statuses: the old names become "Submitted". */
export const normalizeStatus = (status: string): AssessmentStatus =>
  LEGACY_STATUSES[status] ?? (status as AssessmentStatus);

export const isCompletedStatus = (status: string): boolean =>
  COMPLETED_STATUSES.includes(normalizeStatus(status));
