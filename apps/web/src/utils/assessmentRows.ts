import type { Assessment } from "../types/assessment";
import {
  arrangeAssessments,
  isFinishedEarlier,
  matchesAssessmentFilter,
  matchesSearch,
  type AssessmentGroup,
} from "./semesterAssessments";
import { notesToRetry, type UnsavedNote } from "./notes";

// Fewer finished assessments than this stay in the list
const FOLD_AT = 3;

export interface ClosedNote {
  id: string;
  notes: string;
  /** The snapshot this note closed over; a newer snapshot ends the overlay. */
  over: readonly Assessment[];
}

export interface ArrangeRowsOptions {
  filter: string;
  search: string;
  sort: string;
  editingId: string | null;
  showEarlier: boolean;
  now: Date;
}

export interface ArrangedRows {
  groups: AssessmentGroup[];
  /** Count of finished assessments folded above the list; 0 when nothing folds. */
  earlierCount: number;
  visibleIds: string[];
}

/**
 * Lays pending deletes and a just-closed note over the live assessments so a deleted row leaves
 * at once and a saved note does not flash before the listener reports it, and a note that wasn't
 * saved, so its text stays on the row.
 */
export function withLocalChanges(
  assessments: Assessment[],
  deletingIds: readonly string[],
  closedNote: ClosedNote | null,
  unsavedNotes: ReadonlyMap<string, UnsavedNote> = new Map(),
): Assessment[] {
  const note = closedNote && closedNote.over === assessments ? closedNote : null;
  if (deletingIds.length === 0 && !note && unsavedNotes.size === 0) return assessments;
  const deleting = new Set(deletingIds);
  const result: Assessment[] = [];
  for (const assessment of assessments) {
    if (assessment.id && deleting.has(assessment.id)) continue;
    const unsaved = assessment.id ? unsavedNotes.get(assessment.id) : undefined;
    if (unsaved) {
      result.push({ ...assessment, notes: notesToRetry(unsaved, assessment) ?? "" });
      continue;
    }
    result.push(
      note && assessment.id === note.id ? { ...assessment, notes: note.notes } : assessment,
    );
  }
  return result;
}

/** Filters, groups, and optionally folds finished-earlier assessments for the table. */
export function arrangeRows(
  assessments: Assessment[],
  { filter, search, sort, editingId, showEarlier, now }: ArrangeRowsOptions,
): ArrangedRows {
  const allGroups = arrangeAssessments(
    assessments.filter(
      (assessment) =>
        // Saving a date clears needsReview before the server answers, and the form must outlast that.
        (editingId !== null && assessment.id === editingId) ||
        (matchesAssessmentFilter(assessment, filter, now) && matchesSearch(assessment, search)),
    ),
    sort,
  );
  // Chronological order puts finished work on top as the term goes on, so it folds there
  const earlier =
    sort === "due" && filter === "all" && !search.trim()
      ? allGroups.flatMap((group) => group.assessments).filter((a) => isFinishedEarlier(a, now))
      : [];
  const earlierCount = earlier.length >= FOLD_AT ? earlier.length : 0;
  const groups =
    earlierCount > 0 && !showEarlier
      ? allGroups.map((group) => ({
          ...group,
          assessments: group.assessments.filter((a) => !earlier.includes(a)),
        }))
      : allGroups;
  const visibleIds = groups.flatMap(({ assessments: rows }) =>
    rows.map(({ id }) => id ?? "").filter(Boolean),
  );
  return { groups, earlierCount, visibleIds };
}
