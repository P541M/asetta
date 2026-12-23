import { useCallback, useState } from "react";
import { getDoc, writeBatch } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../lib/firestore";
import { getAssessmentDocRef } from "../lib/firebaseUtils";
import type { Assessment } from "../types/assessment";
import { restorableAssessment } from "../utils/restoreAssessment";
import { createDeleteUndo, type DeleteNotice } from "./deleteUndo";

/**
 * Deletes assessments at once and offers to undo it, instead of asking first: quicker, and safer,
 * since a confirmation is answered before it is read. The deleted docs are read first and written
 * back as they were (`restorableAssessment`). Each delete and each undo is one batch, so a list
 * never comes back half deleted. A refused undo keeps its copy until it works or is dismissed
 * (`deleteUndo` holds the rules).
 */
export function useUndoableDelete(semesterId: string) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [notice, setNotice] = useState<DeleteNotice | null>(null);
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const [deletes] = useState(() => createDeleteUndo(setNotice));

  const remove = useCallback(
    async (assessments: Assessment[]): Promise<void> => {
      const ids = assessments.map((assessment) => assessment.id).filter((id): id is string => !!id);
      if (!uid || ids.length === 0) return;
      setDeletingIds((prev) => [...prev, ...ids]);
      try {
        const refs = ids.map((id) => getAssessmentDocRef(uid, semesterId, id));
        const docs = await Promise.all(refs.map((ref) => getDoc(ref)));
        const batch = writeBatch(db);
        refs.forEach((ref) => batch.delete(ref));
        await batch.commit();
        const label =
          ids.length === 1 ? assessments[0].assignmentName : `${ids.length} assessments`;
        deletes.deleted(
          docs
            .filter((snapshot) => snapshot.exists())
            .map((snapshot) => ({ id: snapshot.id, data: snapshot.data() })),
          label,
          (toRestore) => {
            const restore = writeBatch(db);
            toRestore.forEach(({ id, data }) =>
              restore.set(getAssessmentDocRef(uid, semesterId, id), restorableAssessment(data)),
            );
            return restore.commit();
          },
        );
      } catch (error) {
        console.error("Error deleting assessments:", error);
        deletes.deleteFailed();
      } finally {
        setDeletingIds((prev) => prev.filter((id) => !ids.includes(id)));
      }
    },
    [uid, semesterId, deletes],
  );

  return { notice, deletingIds, remove, undo: deletes.undo, dismiss: deletes.dismiss };
}
