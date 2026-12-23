import { useCallback, useState } from "react";
import { User } from "firebase/auth";
import { updateDoc } from "firebase/firestore";
import { getAssessmentDocRef } from "../lib/firebaseUtils";
import { GradeEdit } from "../utils/gradeCalculations";
import { createSaveQueue, type SaveQueueState } from "./assessmentSaveQueue";

/** The fields one auto-save writes: a grade calculator edit, or a note. */
type AssessmentEdit = Partial<GradeEdit> | { notes: string | null; updatedAt: Date };

/**
 * Debounced per-assessment saves for the grade calculator and the row notes (`assessmentSaveQueue`
 * holds the queue rules).
 *
 * Saves are queued from user edits only: data arriving from the live listener is
 * not an edit and must never trigger a write. Each queued save captures its document
 * ref at edit time, so switching semesters mid-debounce cannot retarget a
 * pending write to a path where the assessment does not exist. `flush` runs what is queued at
 * once, for an editor that closes before its debounce ends.
 */
export function useAssessmentAutoSave<Fields extends AssessmentEdit = AssessmentEdit>(
  user: User | null,
  semesterId: string,
) {
  const [state, setState] = useState<SaveQueueState<Fields>>({ status: "idle", refused: {} });
  const [queue] = useState(() => createSaveQueue<Fields>(setState));

  const queueSave = useCallback(
    (assessmentId: string, fields: Fields) => {
      if (!user || !semesterId) return;
      const assessmentRef = getAssessmentDocRef(user.uid, semesterId, assessmentId);
      queue.add(assessmentId, fields, (unsaved) => updateDoc(assessmentRef, { ...unsaved }));
    },
    [user, semesterId, queue],
  );

  return {
    ...state,
    queueSave,
    flush: queue.flush,
    retry: queue.retry,
    keepOnly: queue.keepOnly,
  };
}
