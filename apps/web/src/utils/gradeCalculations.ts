import { Assessment, AssessmentStatus } from "../types/assessment";
import { DEFAULT_COURSE_PREFERENCES } from "../types/coursePreferences";
import { isCompletedStatus } from "../constants/assessment";
import { parseLocalDateTime } from "./dateUtils";
import { parseNumberInput } from "./numberInput";

/**
 * The mark an assessment counts toward the grade with, or null while it is still to be
 * graded. A completed assessment counts with its mark; a Missed one without a mark counts
 * as 0.
 */
const countedMark = (a: Assessment): number | null => {
  if (!isCompletedStatus(a.status)) return null;
  if (a.mark !== null && a.mark !== undefined) return a.mark;
  return a.status === "Missed" ? 0 : null;
};

/**
 * Points earned from completed bonus work. Added after the regular average so a 5% bonus adds
 * 5 points to the final grade instead of inflating the average over a small graded weight.
 */
const bonusPoints = (assessments: Assessment[]): number =>
  assessments.reduce(
    (sum, assessment) =>
      assessment.isBonus ? sum + ((countedMark(assessment) ?? 0) * assessment.weight) / 100 : sum,
    0,
  );

/**
 * Weighted average over the graded regular assessments plus any earned bonus points, as a
 * percentage. Returns null ("no grade yet") until graded regular assessments carry some weight.
 */
export function computeCurrentGrade(assessments: Assessment[]): number | null {
  let weightedSum = 0;
  let gradedWeight = 0;
  for (const assessment of assessments) {
    if (assessment.isBonus) continue;
    const mark = countedMark(assessment);
    if (mark === null) continue;
    weightedSum += (mark * assessment.weight) / 100;
    gradedWeight += assessment.weight;
  }
  return gradedWeight > 0 ? (weightedSum / gradedWeight) * 100 + bonusPoints(assessments) : null;
}

export function computeTotalWeight(assessments: Assessment[]): number {
  const total = assessments.reduce(
    (sum, assessment) => (assessment.isBonus ? sum : sum + assessment.weight),
    0,
  );
  return Number(total.toFixed(2));
}

export function computeBonusWeight(assessments: Assessment[]): number {
  const total = assessments.reduce(
    (sum, assessment) => (assessment.isBonus ? sum + assessment.weight : sum),
    0,
  );
  return Number(total.toFixed(2));
}

/**
 * The points an assessment puts toward the final grade, or null while it has no mark. A Missed
 * one without a mark earns 0.
 */
export function earnedPoints(assessment: Assessment): number | null {
  const mark = assessment.mark ?? (assessment.status === "Missed" ? 0 : null);
  return mark === null ? null : (mark * assessment.weight) / 100;
}

/**
 * Average mark needed on the remaining regular assessments to reach `targetGrade`.
 * Returns null when nothing weighted and regular is left to grade.
 */
export function calculateRequiredGrade(
  assessments: Assessment[],
  targetGrade: number,
  totalWeight: number,
): number | null {
  let earnedWeightedSum = 0;
  let remainingWeight = 0;
  for (const assessment of assessments) {
    if (assessment.isBonus) continue;
    const mark = countedMark(assessment);
    if (mark === null) remainingWeight += assessment.weight;
    else earnedWeightedSum += (mark * assessment.weight) / 100;
  }

  if (remainingWeight <= 0) return null;

  const targetWeightedSum = ((targetGrade - bonusPoints(assessments)) * totalWeight) / 100;
  return ((targetWeightedSum - earnedWeightedSum) / remainingWeight) * 100;
}

export const hasBonusLeft = (assessments: Assessment[]): boolean =>
  assessments.some(
    (assessment) =>
      assessment.isBonus === true && assessment.weight > 0 && countedMark(assessment) === null,
  );

/**
 * The grades tab's mark edit: an empty field clears the mark, and a number is floored at 0 with
 * no cap (bonus marks). Text that isn't a number ("-", the "." of ".5", "17/2") changes nothing and
 * returns `assessments` itself; `revertedMark` then takes back what was typed before it. Entering a mark makes a Not started or
 * In progress assessment Submitted; Submitted and Missed keep their status, and clearing a mark
 * never changes it, so a stray keystroke can't turn a Missed assessment into a Submitted one.
 */
export function applyMarkInput(
  assessments: Assessment[],
  assessmentId: string,
  raw: string,
): Assessment[] {
  const typed = parseNumberInput(raw);
  if (raw !== "" && typed === null) return assessments;
  const mark = typed === null ? null : Math.max(0, typed);
  return assessments.map((assessment) => {
    if (assessment.id !== assessmentId) return assessment;
    const status =
      mark !== null && !isCompletedStatus(assessment.status)
        ? ("Submitted" as const)
        : assessment.status;
    return { ...assessment, mark, status };
  });
}

/** A grade calculator edit: the fields its auto-save writes. */
export interface GradeEdit {
  mark: number | null;
  weight: number;
  status: AssessmentStatus;
}

/**
 * The edit that puts back the mark and status an assessment had when its mark field was entered
 * (`before`), or null when they never changed. The mark saves while it is typed, so by the "/" of
 * "17/20" a 17 and its Submitted are queued or already saved, and neither may stay.
 */
export function revertedMark(assessment: Assessment, before: Assessment): GradeEdit | null {
  const mark = before.mark ?? null;
  if ((assessment.mark ?? null) === mark && assessment.status === before.status) return null;
  return { mark, weight: assessment.weight, status: before.status };
}

/**
 * The fields of `edit` that `assessment` doesn't have yet. Only these are saved, so an edit of the
 * mark never writes back a weight or status that has changed elsewhere since.
 */
export function changedFields(
  assessment: Assessment,
  edit: Partial<GradeEdit>,
): Partial<GradeEdit> {
  const shown: Partial<GradeEdit> = { ...assessment, mark: assessment.mark ?? null };
  return Object.fromEntries(
    Object.entries(edit).filter(([field, value]) => shown[field as keyof GradeEdit] !== value),
  );
}

/**
 * The live assessments with the grade calculator's unsaved edits over them. Its saves are
 * debounced, so for a moment an edit exists only here; the live data catches up once it saves.
 */
export function withEdits(
  assessments: Assessment[],
  edits: Record<string, Partial<GradeEdit>>,
): Assessment[] {
  return assessments.map((assessment) => {
    const edit = assessment.id ? edits[assessment.id] : undefined;
    return edit ? { ...assessment, ...edit } : assessment;
  });
}

/**
 * The edits the live data doesn't show yet. One it shows has been saved and drops out, so a
 * later change from elsewhere isn't hidden behind it; so does one whose assessment is gone.
 * Returns `edits` itself when nothing drops.
 */
export function pendingEdits(
  edits: Record<string, Partial<GradeEdit>>,
  assessments: Assessment[],
): Record<string, Partial<GradeEdit>> {
  const live = new Map(assessments.map((assessment) => [assessment.id, assessment]));
  const pending = Object.entries(edits).filter(([id, edit]) => {
    const assessment = live.get(id);
    return assessment !== undefined && Object.keys(changedFields(assessment, edit)).length > 0;
  });
  return pending.length === Object.keys(edits).length ? edits : Object.fromEntries(pending);
}

/** The target grade a course is held to: the stored one, else the default; a saved 0 stays 0. */
export const resolveTargetGrade = (stored: number | undefined): number =>
  stored ?? DEFAULT_COURSE_PREFERENCES.targetGrade;

/**
 * A target or weight field's text as a percentage from 0 to 100, or null when it isn't a number.
 * Deleting a value to retype it leaves no number for a moment, and that must not
 * save 0; the field snaps back to the saved value on blur.
 */
export const parsePercentInput = (raw: string): number | null => {
  const value = parseNumberInput(raw);
  return value === null ? null : Math.min(100, Math.max(0, value));
};

/**
 * What leaving the target-grade field saves: the typed target, or null when the field was
 * left without a number (the saved target stays) or with the saved target itself. The field
 * saves only when left, never per keystroke.
 */
export const targetToSave = (typed: number | null, saved: number): number | null =>
  typed === null || typed === saved ? null : typed;

/**
 * The grades tab's weight edit for `assessment` as shown (unsaved edits included). Text that isn't
 * a number goes back to `weightBefore`, the weight the field had when it was entered, or saves
 * nothing when it is already there: deleting "10" digit by digit queues or saves 1 on the way, and
 * the empty field must not leave that.
 * The mark and status go along unchanged.
 */
export function weightEdit(
  assessment: Assessment,
  raw: string,
  weightBefore: number,
): GradeEdit | null {
  const typed = parsePercentInput(raw);
  if (typed === null && assessment.weight === weightBefore) return null;
  return {
    mark: assessment.mark ?? null,
    weight: typed ?? weightBefore,
    status: assessment.status,
  };
}

/** The grade breakdown's status marker for a row. */
export type BreakdownStatus = "submitted" | "missed" | "review" | "overdue" | "pending";

/**
 * Which marker a breakdown row shows; overdue is derived from the due date, not stored. A
 * Missed assessment says so whatever its date, since the grade counts it (as 0 without a mark).
 * An open flagged assessment's date is a placeholder, so it is never overdue.
 */
export function breakdownStatus(assessment: Assessment, now: Date): BreakdownStatus {
  if (assessment.status === "Submitted") return "submitted";
  if (assessment.status === "Missed") return "missed";
  if (assessment.needsReview) return "review";
  return parseLocalDateTime(assessment.dueDate, assessment.dueTime) < now ? "overdue" : "pending";
}

/** A weight or a share of one: two decimals at most, and none it doesn't have. */
export const formatPercent = (value: number): string => `${Number(value.toFixed(2))}%`;

/** A weight in words: "5%", "5% bonus", "Bonus" with no weight to show, or null. */
export const weightText = (
  { weight, isBonus }: Pick<Assessment, "weight" | "isBonus">,
  showWeight = true,
): string | null => {
  const shown = showWeight && weight > 0 ? formatPercent(weight) : null;
  if (!isBonus) return shown;
  return shown ? `${shown} bonus` : "Bonus";
};

/** A percentage rounded the way the summary prints it. */
const shown = (percentage: number): number => Number(percentage.toFixed(1));

export interface CurrentGradeView {
  /** The grade the meter is drawn at. */
  value: number;
  /** The number as shown, one decimal, without the % sign. */
  text: string;
}

/**
 * How a grade is shown: a percentage only. A letter or a GPA would need the student's own
 * school's scale, which differs by school and country.
 */
export function currentGradeView(grade: number): CurrentGradeView {
  const value = shown(grade);
  return { value, text: value.toFixed(1) };
}

export type RequiredGradeView =
  { kind: "secured" } | { kind: "needed"; text: string; reachable: boolean };

/**
 * How the target tile states the average needed on the remaining assessments. At 0 or
 * below (shown value) the target holds even with no more marks, so it is "secured".
 */
export function requiredGradeView(required: number): RequiredGradeView {
  const value = shown(required);
  if (value <= 0) return { kind: "secured" };
  return { kind: "needed", text: value.toFixed(1), reachable: value <= 100 };
}
