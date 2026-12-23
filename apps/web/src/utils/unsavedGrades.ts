import type { Assessment } from "../types/assessment";

/**
 * Says which work has edits that weren't saved, or null when none has. Work outside the open course
 * is named with its own course, since the page doesn't say it.
 */
export function unsavedGradesText(
  refusedIds: readonly string[],
  assessments: readonly Assessment[],
  openCourse: string | null,
): string | null {
  const unsaved = assessments.filter(({ id }) => id !== undefined && refusedIds.includes(id));
  if (unsaved.length === 0) return null;
  if (unsaved.length > 2) return `Your changes to ${unsaved.length} assessments weren't saved.`;
  const names = unsaved.map(({ assignmentName, courseName }) =>
    courseName === openCourse ? assignmentName : `${assignmentName} (${courseName})`,
  );
  return `Your changes to ${names.join(" and ")} weren't saved.`;
}
