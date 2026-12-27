import type { Assessment } from "../types/assessment";
import { formatLocalDateTime } from "./dateUtils";
import { dueMoment, isElsewhere } from "./dueMoment";
import { weightNote } from "./gradeCalculations";
import { toMillis } from "./refusedWrites";

/** The longest note, HTML included, that firestore.rules accepts. */
export const MAX_NOTES_LENGTH = 100_000;

const BULLET = "• ";

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&amp;": "&",
};

/** The editor's HTML as plain text: one line per paragraph or list item, no empty lines. */
export function notesText(html: string): string {
  return html
    .replace(/<li\b[^>]*>/gi, `\n${BULLET}`)
    .replace(/<br\b[^>]*>|<\/(?:p|h[1-6]|li|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity])
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && line !== BULLET.trim())
    .join("\n");
}

/** What a note saves as: null when it holds no text, which removes it. */
export function notesToSave(html: string): string | null {
  return notesText(html) === "" ? null : html;
}

/** The assessment as plain text, for the clipboard. */
export function assessmentDetails(assessment: Assessment): string {
  const { assignmentName, courseName, dueDate, dueTime, weight, isBonus, status } = assessment;
  const notes = notesText(assessment.notes ?? "");
  const due = isElsewhere(assessment)
    ? dueMoment(assessment).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "numeric",
        timeZoneName: "short",
      })
    : formatLocalDateTime(dueDate, dueTime);
  return [
    `Assessment: ${assignmentName}`,
    `Course: ${courseName}`,
    `Due: ${due}`,
    ...(weight > 0 || isBonus ? [`Weight: ${weight}%${weightNote(assessment)}`] : []),
    `Status: ${status}`,
    ...(notes ? [`\nNotes:\n${notes}`] : []),
  ].join("\n");
}

export interface UnsavedNote {
  /** What the student wrote, null when they emptied it. */
  notes: string | null;
  editedAt: Date;
  /** What the server held when they wrote it. */
  savedNotes: string | null;
}

/**
 * What trying again saves: the student's text, after any text saved elsewhere since they wrote it,
 * so neither replaces the other.
 */
export function notesToRetry(
  unsaved: UnsavedNote,
  saved: { notes?: string | null; updatedAt?: unknown },
): string | null {
  const savedNotes = saved.notes || null;
  const mine = unsaved.notes ?? "";
  const savedAt = toMillis(saved.updatedAt);
  // The time alone isn't enough: a new status moves it too
  const isNewer =
    savedNotes !== unsaved.savedNotes && savedAt !== null && savedAt > unsaved.editedAt.getTime();
  if (!isNewer || savedNotes === null) return unsaved.notes;
  // While a retry is on its way, the live data already holds the student's text
  return savedNotes.endsWith(mine) ? savedNotes : savedNotes + mine;
}

/** Which notes aren't saved, or null when all are. */
export function unsavedNotesText(
  notes: readonly { name: string; courseName: string }[],
): string | null {
  if (notes.length === 0) return null;
  const [first, second] = notes.map(({ name, courseName }) => `${name} (${courseName})`);
  if (notes.length === 1) return `Note not saved: ${first}`;
  if (notes.length === 2) return `Notes not saved: ${first} and ${second}`;
  return `Notes not saved: ${first} and ${notes.length - 1} others`;
}
