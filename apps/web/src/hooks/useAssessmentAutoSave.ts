import { useCallback, useEffect, useRef, useState } from "react";
import { User } from "firebase/auth";
import { updateDoc } from "firebase/firestore";
import { getAssessmentDocRef } from "../lib/firebaseUtils";
import { GradeEdit } from "../utils/gradeCalculations";
import { createSaveQueue, type SaveQueueState } from "./assessmentSaveQueue";
import { reportRefusedChange, track } from "./pendingWrites";

/**
 * Debounced per-assessment saves for the grade calculator (`assessmentSaveQueue` holds the queue
 * rules).
 *
 * Saves are queued from user edits only: data arriving from the live listener is
 * not an edit and must never trigger a write. Each queued save captures its document
 * ref at edit time, so switching semesters mid-debounce cannot retarget a
 * pending write to a path where the assessment does not exist.
 */
export function useAssessmentAutoSave(user: User | null, semesterId: string) {
  const [state, setState] = useState<SaveQueueState<Partial<GradeEdit>>>({
    status: "idle",
    refused: {},
  });
  const [queue] = useState(() => createSaveQueue<Partial<GradeEdit>>(setState));
  const isGone = useRef(false);

  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const queueSave = useCallback(
    (assessmentId: string, fields: Partial<GradeEdit>) => {
      if (!user || !semesterId) return;
      const assessmentRef = getAssessmentDocRef(user.uid, semesterId, assessmentId);
      queue.add(assessmentId, fields, (unsaved) =>
        track(updateDoc(assessmentRef, { updatedAt: new Date(), ...unsaved })).catch((error) => {
          if (isGone.current) void reportRefusedChange(assessmentRef);
          throw error;
        }),
      );
    },
    [user, semesterId, queue],
  );

  return {
    ...state,
    queueSave,
    retry: queue.retry,
    keepOnly: queue.keepOnly,
  };
}
