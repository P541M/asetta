import type { Assessment } from "../types/assessment";
import { applyMarkInput, type GradeEdit, revertedMark, withMark } from "./gradeCalculations";

/** Marks a student is trying, by assessment ID. They live in the page's memory and are never saved. */
export type TrialMarks = Readonly<Record<string, number>>;

export const NO_TRIALS: TrialMarks = {};

/** Whether an assessment has no mark yet, whatever its status. */
export const isUnmarked = (assessment: Assessment): boolean =>
  assessment.mark === null || assessment.mark === undefined;

/**
 * The trials whose assessments are still in the course and still unmarked. Returns `trials` itself
 * when nothing drops, so callers can compare identity during render.
 */
export function openTrials(trials: TrialMarks, assessments: Assessment[]): TrialMarks {
  const entries = Object.entries(trials);
  if (entries.length === 0) return trials;
  const unmarked = new Set(
    assessments
      .filter((assessment) => assessment.id && isUnmarked(assessment))
      .map((assessment) => assessment.id),
  );
  const kept = entries.filter(([id]) => unmarked.has(id));
  if (kept.length === entries.length) return trials;
  return kept.length === 0 ? NO_TRIALS : Object.fromEntries(kept);
}

/**
 * Lays each trial mark over its unmarked assessment. Returns `assessments` itself when there are
 * no trials, and never changes an assessment that already has a mark.
 */
export function withTrialMarks(assessments: Assessment[], trials: TrialMarks): Assessment[] {
  if (Object.keys(trials).length === 0) return assessments;
  return assessments.map((assessment) => {
    if (!assessment.id || !isUnmarked(assessment)) return assessment;
    const trial = trials[assessment.id];
    return trial === undefined ? assessment : withMark(assessment, trial);
  });
}

export type MarkInput = { trials: TrialMarks } | { save: GradeEdit };

/**
 * What typing in a mark field does: when `trials` is null the result goes to the save queue;
 * otherwise it updates the in-memory trials and never returns an edit to save. Both modes parse
 * and revert text through the same rules.
 */
export function markInput(
  shown: Assessment[],
  assessmentId: string,
  raw: string,
  before: Assessment | null,
  trials: TrialMarks | null,
): MarkInput | null {
  const marked = applyMarkInput(shown, assessmentId, raw);
  let edit: GradeEdit | null = null;
  if (marked === shown) {
    const row = shown.find((assessment) => assessment.id === assessmentId);
    edit = row && before ? revertedMark(row, before) : null;
  } else {
    const edited = marked.find((assessment) => assessment.id === assessmentId);
    if (edited) {
      edit = {
        mark: edited.mark ?? null,
        weight: edited.weight,
        status: edited.status,
      };
    }
  }
  if (!edit) return null;
  if (trials === null) return { save: edit };
  if (edit.mark === null) {
    if (!(assessmentId in trials)) return { trials };
    const next = { ...trials };
    delete next[assessmentId];
    return { trials: Object.keys(next).length === 0 ? NO_TRIALS : next };
  }
  return { trials: { ...trials, [assessmentId]: edit.mark } };
}
