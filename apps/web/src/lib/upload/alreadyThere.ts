import type { ExtractionResult } from "../../types/upload";
import { MAX_COURSE_NAME_LENGTH } from "../../utils/courseName";
import { courseKey } from "../../utils/courseSuggestions";
import { countOf } from "../../utils/text";
import { MAX_ASSESSMENT_NAME_LENGTH, cleanText } from "./normalize";

/** What two assessments are compared by. Saved docs may hold anything, so nothing is assumed. */
export interface Comparable {
  courseName?: unknown;
  assignmentName?: unknown;
  dueDate?: unknown;
  needsReview?: unknown;
}

export const nameKey = ({ courseName, assignmentName }: Comparable): string =>
  JSON.stringify([
    courseKey(cleanText(courseName, MAX_COURSE_NAME_LENGTH)),
    // Punctuation stays: "Lab 1.1" and "Lab 11" are two labs
    cleanText(assignmentName, MAX_ASSESSMENT_NAME_LENGTH).toLowerCase(),
  ]);

/**
 * The assessments of one outline that the semester doesn't have yet: no saved one has the same
 * course, name and due date.
 *
 * Each saved assessment accounts for one found, so an outline's own repeats ("Quiz" twice on one
 * day) are all kept the first time and none the second. One without a due date holds only its
 * upload day, so its date is never compared: it is known when the semester has its name in that
 * course, with or without a date. A dated one is new beside a saved one that still has no date,
 * because its date is what the student is missing; the result then asks about the pair
 * (`moved.ts`).
 */
export function newAssessments<T extends Comparable>(
  found: readonly T[],
  saved: readonly Comparable[],
): T[] {
  const unmatched = saved.map((assessment) => ({ assessment, name: nameKey(assessment) }));
  const known = new Set<T>();
  const match = (candidate: T, isSame: (assessment: Comparable) => boolean): void => {
    if (known.has(candidate)) return;
    const name = nameKey(candidate);
    const index = unmatched.findIndex((entry) => entry.name === name && isSame(entry.assessment));
    if (index === -1) return;
    unmatched.splice(index, 1);
    known.add(candidate);
  };

  const undated = found.filter(({ needsReview }) => needsReview);
  // Dated ones first, or an undated one of the same name could use up the one they match
  for (const candidate of found) {
    if (candidate.needsReview) continue;
    match(candidate, (one) => !one.needsReview && one.dueDate === candidate.dueDate);
  }
  for (const candidate of undated) match(candidate, (one) => Boolean(one.needsReview));
  for (const candidate of undated) match(candidate, () => true);

  return found.filter((candidate) => !known.has(candidate));
}

/** What the student is told about assessments the semester already had; null when there were none. */
export function alreadyThereText({
  totalAssessments,
  alreadyThere = 0,
}: Pick<ExtractionResult, "totalAssessments" | "alreadyThere">): string | null {
  if (alreadyThere === 0) return null;
  const one = alreadyThere === 1;
  if (totalAssessments === 0) {
    return `${one ? "The" : "All"} ${countOf(alreadyThere, "assessment")} found ${
      one ? "is" : "are"
    } already in this semester, so nothing was added.`;
  }
  return `${alreadyThere} of the assessments found ${
    one ? "was" : "were"
  } already in this semester, so ${one ? "it wasn't" : "they weren't"} added again.`;
}

/** The upload in one or two sentences, as the page shows it. */
export function uploadSummary(
  result: Pick<ExtractionResult, "processedFiles" | "totalAssessments" | "alreadyThere">,
): string {
  const { processedFiles, totalAssessments, alreadyThere = 0 } = result;
  const nothingNew = totalAssessments === 0 && alreadyThere > 0;
  return [
    `Processed ${countOf(processedFiles, "file")}${
      nothingNew ? "" : `, added ${countOf(totalAssessments, "assessment")}`
    }.`,
    alreadyThereText(result),
  ]
    .filter(Boolean)
    .join(" ");
}
