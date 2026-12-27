/**
 * What each doc needs when an update is applied or undone, given the doc as it is now. The
 * transactions that read the docs and write them are in `hooks/courseUpdates.ts`.
 */

import type { DocumentData } from "firebase/firestore";
import { hasNoDate, storedDueTime } from "../lib/upload/moved";
import type { Assessment } from "../types/assessment";
import type { AddedAssessment, PlannedEdit } from "./courseUpdate";
import { restorableAssessment } from "./restoreAssessment";
import { assessmentFromDoc } from "./semesterAssessments";

export interface ChangedDoc {
  id: string;
  assignmentName: string;
  /** Where the doc goes if undoing it has to create it again. */
  replacementId: string;
  before: DocumentData;
  /** What the update wrote, so an undo leaves what was changed since. */
  date?: { dueDate: string; dueTime?: string };
  weight?: number;
}

export interface UpdateUndo {
  changed: ChangedDoc[];
  added: { id: string; data: AddedAssessment }[];
  deleted: { id: string; data: DocumentData }[];
}

type Step = "write" | "done" | "changed";

const weightOf = (doc: DocumentData): number => doc.weight || 0;

/** `before` is the doc as an earlier try of this same update read it, if one did. */
export function editStep(
  edit: PlannedEdit,
  doc: DocumentData | undefined,
  before: DocumentData | undefined,
): Step {
  if (!doc) return "changed";
  const { date, weight } = edit;
  const isUndated = hasNoDate(doc);

  const isOnDate =
    !date ||
    (!isUndated &&
      doc.dueDate === date.to.dueDate &&
      storedDueTime(doc.dueTime) === date.to.dueTime);
  if (before && isOnDate && (!weight || weightOf(doc) === weight.to)) return "done";

  const isDateAsReviewed =
    !date ||
    (date.from.dueDate === null
      ? isUndated
      : !isUndated &&
        doc.dueDate === date.from.dueDate &&
        storedDueTime(doc.dueTime) === date.from.dueTime);
  return isDateAsReviewed && (!weight || weightOf(doc) === weight.from) ? "write" : "changed";
}

export function removeStep(
  reviewed: Assessment,
  doc: DocumentData | undefined,
  before: DocumentData | undefined,
): Step {
  if (!doc) return before ? "done" : "changed";
  const now = assessmentFromDoc(reviewed.id!, doc);
  const isAsReviewed =
    now.assignmentName === reviewed.assignmentName &&
    now.needsReview === reviewed.needsReview &&
    // An undated one is read as due today, which moves on
    (now.needsReview || now.dueDate === reviewed.dueDate) &&
    now.dueTime === reviewed.dueTime &&
    now.weight === reviewed.weight &&
    now.status === reviewed.status &&
    (now.mark ?? null) === (reviewed.mark ?? null) &&
    now.notes === reviewed.notes;
  return isAsReviewed ? "write" : "changed";
}

export type UndoStep =
  /** `isLeft` says something stays as it is because it was changed since. */
  | { kind: "none"; isLeft: boolean }
  /** A field that is undefined is removed. */
  | { kind: "update"; fields: Record<string, unknown>; isLeft: boolean }
  /** The doc is created again under its replacement ID, and the current one deleted. */
  | { kind: "replace"; data: DocumentData; isLeft: boolean };

const withoutUndefined = (data: DocumentData): DocumentData =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));

export function undoChangeStep(
  { before, date, weight }: ChangedDoc,
  current: DocumentData | undefined,
  hasReplacement: boolean,
): UndoStep {
  if (!current) return { kind: "none", isLeft: !hasReplacement };
  let isLeft = false;
  const fields: Record<string, unknown> = {};
  const wasFlagged = before.needsReview === true;
  let restoresDate = false;

  if (date) {
    const isAsWritten =
      !hasNoDate(current) &&
      current.dueDate === date.dueDate &&
      (date.dueTime === undefined || storedDueTime(current.dueTime) === date.dueTime);
    const isAsBefore = wasFlagged
      ? current.needsReview === true
      : current.dueDate === before.dueDate &&
        (date.dueTime === undefined || current.dueTime === before.dueTime);
    if (isAsWritten) {
      restoresDate = true;
      fields.dueDate = before.dueDate;
      if (date.dueTime !== undefined) fields.dueTime = before.dueTime;
    } else if (!isAsBefore) {
      isLeft = true;
    }
  }

  if (weight !== undefined) {
    if (weightOf(current) === weight) fields.weight = before.weight;
    else if (weightOf(current) !== weightOf(before)) isLeft = true;
  }

  if (Object.keys(fields).length === 0) return { kind: "none", isLeft };
  // The rules let a client set the review flag only on a doc it creates
  if (restoresDate && wasFlagged) {
    const data = restorableAssessment(
      withoutUndefined({
        ...current,
        ...fields,
        needsReview: true,
        dateAsWritten: before.dateAsWritten,
      }),
    );
    return { kind: "replace", data, isLeft };
  }
  return { kind: "update", fields, isLeft };
}

/** An added one goes only while nobody has touched it. */
export function undoAddStep(
  added: AddedAssessment,
  current: DocumentData | undefined,
): "delete" | "gone" | "left" {
  if (!current) return "gone";
  const isUntouched =
    current.updatedAt == null &&
    current.mark == null &&
    !current.notes &&
    // The grade calculator saves status and weight without updatedAt, so each field is checked
    current.status === "Not started" &&
    current.assignmentName === added.assignmentName &&
    current.dueDate === added.dueDate &&
    current.dueTime === added.dueTime &&
    current.weight === added.weight;
  return isUntouched ? "delete" : "left";
}
