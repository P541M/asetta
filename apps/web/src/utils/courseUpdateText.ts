/** What an update's review and notices say, where it depends on what was found. */

import type { CourseUpdateAnswer } from "../types/courseUpdate";
import type { AddedAssessment, UpdateLines } from "./courseUpdate";
import type { UpdateUndo } from "./courseUpdateSteps";
import { dueText, inSchoolZone } from "./dueMoment";
import { formatPercent } from "./gradeCalculations";
import { countOf } from "./text";

export const MESSAGE_ONLY_NAMED =
  "Only changes to work the message names are listed. For a change to a whole group or course, or cancelled work, change your assessments by hand.";

export const MAY_MISS_SOME =
  "Some of your assessments weren't found in this outline. It may not have been read in full, so check those yourself.";

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

export const otherCourseText = (other: string, courseName: string): string =>
  `This looks like the outline for ${other}, not ${courseName}. Nothing is ticked, so check before you change anything.`;

/** For an outline of several courses; null when it covers only this one. */
export const leftOutText = (leftOut: readonly string[], courseName: string): string | null =>
  leftOut.length === 0
    ? null
    : `This outline also covers ${listed(leftOut)}. Only ${courseName} is compared.`;

export const differenceCount = ({ changed, found, gone }: UpdateLines): number =>
  changed.length + found.length + gone.length;

export const differencesText = (count: number): string => `${countOf(count, "difference")} found.`;

/** What a review with nothing in it says, or null when there is something to look over. */
export function nothingToReview(
  lines: UpdateLines,
  answer: CourseUpdateAnswer,
  courseName: string,
): { title: string; text: string[] } | null {
  if (differenceCount(lines) > 0) return null;
  if (answer.source === "message") {
    return {
      title: "No changes found",
      text: [
        "We couldn't find a new date or weight for any assessment in this message.",
        MESSAGE_ONLY_NAMED,
      ],
    };
  }
  if (answer.found.length === 0) {
    return answer.leftOut.length > 0
      ? {
          title: "Another course's outline",
          text: [`This outline covers ${listed(answer.leftOut)}, not ${courseName}.`],
        }
      : {
          title: "No assessments found",
          text: ["We couldn't find any graded work in this outline."],
        };
  }
  const leftOut = leftOutText(answer.leftOut, courseName);
  return {
    title: "Nothing is different",
    text: [
      "The dates and weights in this outline match what you have.",
      ...(answer.otherCourse ? [otherCourseText(answer.otherCourse, courseName)] : []),
      ...(leftOut ? [leftOut] : []),
      ...(lines.mayMissSome ? [MAY_MISS_SOME] : []),
    ],
  };
}

export function addText(
  {
    dueDate,
    dueTime,
    weight,
    needsReview,
  }: Pick<AddedAssessment, "dueDate" | "dueTime" | "weight" | "needsReview">,
  now: Date,
  schoolTimeZone: string | null = null,
) {
  const due = needsReview
    ? "with no due date yet"
    : `due ${dueText(inSchoolZone({ dueDate, dueTime }, schoolTimeZone), true, now)}`;
  return `Add it, ${due}${weight ? `, ${formatPercent(weight)}` : ""}`;
}

export const changesMade = ({ changed, added, deleted }: UpdateUndo): number =>
  added.length +
  deleted.length +
  changed.reduce(
    (sum, { date, weight }) => sum + (date ? 1 : 0) + (weight === undefined ? 0 : 1),
    0,
  );

export const madeText = (count: number, courseName: string): string =>
  `Made ${countOf(count, "change")} to ${courseName}`;

export const undoneExceptText = (names: readonly string[]): string =>
  names.length === 1
    ? `Undone, except ${names[0]}, which was changed since.`
    : `Undone, except ${countOf(names.length, "assessment")} that were changed since.`;
