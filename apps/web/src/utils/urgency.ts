import type { Assessment } from "../types/assessment";
import { countOf } from "./text";

/**
 * Due-date urgency: one label + tint recipe shared by the assessments table and
 * the course cards, so "how urgent is this" always reads the same everywhere.
 */

export const daysUntilLabel = (days: number): string =>
  days < 0
    ? "Overdue"
    : days === 0
      ? "Due today"
      : days === 1
        ? "Due tomorrow"
        : `${days} days left`;

/** Shown instead of the urgency label while an assessment's date is a placeholder. */
export const NEEDS_REVIEW_LABEL = "Check the due date";

/**
 * What to show in place of a placeholder due date. Docs uploaded before `dateAsWritten` was kept
 * have no field at all, so the third line avoids claiming the outline gave no date.
 */
export const outlineDateText = (assessment: Pick<Assessment, "dateAsWritten">): string => {
  if (assessment.dateAsWritten === undefined) return "No due date set yet";
  if (assessment.dateAsWritten === "") return "The outline gives no date";
  return `Outline says: ${assessment.dateAsWritten}`;
};

/** How many placeholder dates there are, worded the same after an upload and on the Overview. */
export const datesToCheckText = (count: number): string =>
  `${countOf(count, "due date")} ${count === 1 ? "needs" : "need"} checking`;

export const urgencyTextClass = (days: number): string =>
  days <= 3 ? "text-destructive" : days <= 7 ? "text-warning" : "text-foreground";
