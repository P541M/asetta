import { useMemo } from "react";
import {
  addDoc,
  deleteField,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../lib/firestore";
import { getAssessmentDocRef, getAssessmentsRef } from "../lib/firebaseUtils";
import type { AssessmentStatus } from "../types/assessment";
import type { EditFields } from "../utils/assessmentEdit";

export interface BestOfEdit {
  group: string | null;
  count: number;
  members: string[];
  left: string[];
}

/**
 * What a student writes to one assessment, from any tab. Each promise rejects when the write is
 * refused, so the caller can say so; the live listener shows what was saved.
 */
export function useAssessmentWrites(semesterId: string) {
  const { user } = useAuth();
  const uid = user?.uid;

  return useMemo(() => {
    const signedIn = (): string => {
      if (!uid) throw new Error("Signed out");
      return uid;
    };
    return {
      add: async ({ isBonus, ...rest }: EditFields): Promise<void> => {
        await addDoc(getAssessmentsRef(signedIn(), semesterId), {
          ...rest,
          ...(isBonus ? { isBonus: true } : {}),
          createdAt: new Date(),
        });
      },
      saveEdit: async (assessmentId: string, { isBonus, ...rest }: EditFields): Promise<void> => {
        await updateDoc(getAssessmentDocRef(signedIn(), semesterId, assessmentId), {
          ...rest,
          isBonus: isBonus ? true : deleteField(),
          // Bonus work cannot belong to a best-of group
          ...(isBonus ? { bestOf: deleteField() } : {}),
          // Saving the form is the student's check of the date, so it clears the review flag
          needsReview: deleteField(),
          updatedAt: new Date(),
        });
      },
      saveStatus: async (assessmentId: string, status: AssessmentStatus): Promise<void> => {
        await updateDoc(getAssessmentDocRef(signedIn(), semesterId, assessmentId), {
          status,
          updatedAt: serverTimestamp(),
        });
      },
      // One batch, so the rows change together instead of one after another
      saveStatuses: async (assessmentIds: string[], status: AssessmentStatus): Promise<void> => {
        const userId = signedIn();
        const batch = writeBatch(db);
        for (const id of assessmentIds) {
          batch.update(getAssessmentDocRef(userId, semesterId, id), {
            status,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      },
      saveBestOf: async ({ group, count, members, left }: BestOfEdit): Promise<void> => {
        const userId = signedIn();
        const groupKey = group ?? doc(getAssessmentsRef(userId, semesterId)).id;
        const batch = writeBatch(db);
        for (const id of members) {
          batch.update(getAssessmentDocRef(userId, semesterId, id), {
            bestOf: { group: groupKey, count },
            updatedAt: serverTimestamp(),
          });
        }
        for (const id of left) {
          batch.update(getAssessmentDocRef(userId, semesterId, id), {
            bestOf: deleteField(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      },
    };
  }, [uid, semesterId]);
}
