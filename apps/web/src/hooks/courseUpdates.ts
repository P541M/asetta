import type { User } from "firebase/auth";
import {
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentData,
} from "firebase/firestore";
import { db } from "../lib/firestore";
import { getAssessmentDocRef, getAssessmentsRef } from "../lib/firebaseUtils";
import type { UpdatePlan } from "../utils/courseUpdate";
import {
  editStep,
  removeStep,
  undoAddStep,
  undoChangeStep,
  type UpdateUndo,
} from "../utils/courseUpdateSteps";
import { restorableAssessment } from "../utils/restoreAssessment";

/**
 * Writes an update in one transaction, so it is never half made and never queued for later.
 * `before` keeps what was read for as long as the review lasts: when the answer to a transaction
 * that worked is lost, the next try still knows how to undo it. `left` names what was changed
 * since the review, and so was left alone.
 */
export async function applyCourseUpdate(
  user: User,
  semesterId: string,
  plan: UpdatePlan,
  before: Map<string, DocumentData>,
): Promise<{ undo: UpdateUndo; left: string[] }> {
  // With an expired ID token offline, Firestore's transaction error check throws on the auth
  // error code and the promise never settles. Reading the token first rejects cleanly.
  await user.getIdToken();

  const refOf = (id: string) => getAssessmentDocRef(user.uid, semesterId, id);
  const replacements = new Map(
    plan.edits.map(({ id }) => [id, doc(getAssessmentsRef(user.uid, semesterId)).id]),
  );

  return runTransaction(db, async (transaction) => {
    const read = async (id: string) => {
      const snapshot = await transaction.get(refOf(id));
      return snapshot.exists() ? snapshot.data() : undefined;
    };
    const edits = await Promise.all(
      plan.edits.map(async (edit) => ({ edit, data: await read(edit.id) })),
    );
    const adds = await Promise.all(
      plan.adds.map(async (add) => ({ add, data: await read(add.id) })),
    );
    const removes = await Promise.all(
      plan.removes.map(async (reviewed) => ({ reviewed, data: await read(reviewed.id!) })),
    );

    const undo: UpdateUndo = { changed: [], added: [], deleted: [] };
    const left: string[] = [];

    for (const { edit, data } of edits) {
      const step = editStep(edit, data, before.get(edit.id));
      if (step === "changed") {
        left.push(edit.assignmentName);
        continue;
      }
      const { date, weight } = edit;
      const isFirstDate = date?.from.dueDate === null;
      const dates = date && {
        dueDate: date.to.dueDate,
        ...(date.to.dueTime === date.from.dueTime ? {} : { dueTime: date.to.dueTime }),
      };
      if (step === "write") {
        before.set(edit.id, data!);
        transaction.update(refOf(edit.id), {
          ...dates,
          ...(isFirstDate ? { needsReview: deleteField(), dateAsWritten: deleteField() } : {}),
          ...(weight ? { weight: weight.to } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      undo.changed.push({
        id: edit.id,
        assignmentName: edit.assignmentName,
        replacementId: replacements.get(edit.id)!,
        before: before.get(edit.id)!,
        ...(dates ? { date: dates } : {}),
        ...(weight ? { weight: weight.to } : {}),
      });
    }

    for (const { add, data } of adds) {
      // There already: an earlier try added it
      if (!data) transaction.set(refOf(add.id), { ...add.data, createdAt: serverTimestamp() });
      undo.added.push(add);
    }

    for (const { reviewed, data } of removes) {
      const id = reviewed.id!;
      const step = removeStep(reviewed, data, before.get(id));
      if (step === "changed") {
        left.push(reviewed.assignmentName);
        continue;
      }
      if (step === "write") {
        before.set(id, data!);
        transaction.delete(refOf(id));
      }
      undo.deleted.push({ id, data: before.get(id)! });
    }

    return { undo, left };
  });
}

/** Takes an update back in one transaction, leaving whatever the student changed since. */
export async function undoCourseUpdate(
  user: User,
  semesterId: string,
  undo: UpdateUndo,
): Promise<{ left: string[] }> {
  await user.getIdToken();
  const refOf = (id: string) => getAssessmentDocRef(user.uid, semesterId, id);

  return runTransaction(db, async (transaction) => {
    const read = async (id: string) => {
      const snapshot = await transaction.get(refOf(id));
      return snapshot.exists() ? snapshot.data() : undefined;
    };
    const changed = await Promise.all(
      undo.changed.map(async (change) => ({
        change,
        current: await read(change.id),
        replacement: await read(change.replacementId),
      })),
    );
    const added = await Promise.all(
      undo.added.map(async (add) => ({ add, current: await read(add.id) })),
    );
    const deleted = await Promise.all(
      undo.deleted.map(async (gone) => ({ gone, current: await read(gone.id) })),
    );

    const left: string[] = [];

    for (const { change, current, replacement } of changed) {
      const step = undoChangeStep(change, current, replacement !== undefined);
      if (step.isLeft) left.push(change.assignmentName);
      if (step.kind === "update") {
        const fields: DocumentData = Object.fromEntries(
          Object.entries(step.fields).map(([key, value]) => [key, value ?? deleteField()]),
        );
        transaction.update(refOf(change.id), { ...fields, updatedAt: serverTimestamp() });
      } else if (step.kind === "replace") {
        // Never one ID deleted and set in one commit: the rules may not see that as a create
        transaction.set(refOf(change.replacementId), {
          ...step.data,
          updatedAt: serverTimestamp(),
        });
        transaction.delete(refOf(change.id));
      }
    }

    for (const { add, current } of added) {
      const step = undoAddStep(add.data, current);
      if (step === "delete") transaction.delete(refOf(add.id));
      if (step === "left") left.push(add.data.assignmentName);
    }

    for (const { gone, current } of deleted) {
      if (!current) transaction.set(refOf(gone.id), restorableAssessment(gone.data));
    }

    return { left };
  });
}
