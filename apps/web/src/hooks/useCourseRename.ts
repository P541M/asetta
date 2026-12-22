import { useState, useCallback } from "react";
import { writeBatch, getDocs, query, where, getDoc, limit } from "firebase/firestore";
import { db } from "../lib/firestore";
import { useAuth } from "../contexts/AuthContext";
import { getAssessmentsRef, getCoursePreferencesDocRef } from "../lib/firebaseUtils";
import { mergeCoursePreferences } from "../utils/coursePreferences";
import { validateCourseName } from "../utils/courseName";

interface UseCourseRenameOptions {
  onSuccess?: (oldName: string, newName: string) => void;
  onError?: (error: string) => void;
}

interface UseCourseRenameReturn {
  renameCourse: (oldName: string, newName: string) => Promise<void>;
  isRenaming: boolean;
  error: string | null;
}

export const useCourseRename = (
  semesterId: string,
  options: UseCourseRenameOptions = {},
): UseCourseRenameReturn => {
  const { user } = useAuth();
  const { onSuccess, onError } = options;
  const [isRenaming, setIsRenaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const renameCourse = useCallback(
    async (oldName: string, newName: string) => {
      if (!user || !semesterId) {
        const errorMsg = "User not authenticated or semester not selected";
        setError(errorMsg);
        onError?.(errorMsg);
        return;
      }

      const validationError = validateCourseName(newName.trim());
      if (validationError) {
        setError(validationError);
        onError?.(validationError);
        return;
      }

      const trimmedNewName = newName.trim();
      const trimmedOldName = oldName.trim();

      if (trimmedOldName === trimmedNewName) {
        const errorMsg = "New course name must be different from current name";
        setError(errorMsg);
        onError?.(errorMsg);
        return;
      }

      setIsRenaming(true);
      setError(null);

      try {
        const assessmentsRef = getAssessmentsRef(user.uid, semesterId);
        // The preferences doc's ID comes from the course name, so the doc moves to the new ID
        const oldPrefsRef = getCoursePreferencesDocRef(user.uid, semesterId, trimmedOldName);
        const newPrefsRef = getCoursePreferencesDocRef(user.uid, semesterId, trimmedNewName);

        // A failed read fails the rename, or a course would lose its color and target
        const [assessmentsSnapshot, sameNameSnapshot, oldPrefsDoc, newPrefsDoc] = await Promise.all(
          [
            getDocs(query(assessmentsRef, where("courseName", "==", trimmedOldName))),
            getDocs(query(assessmentsRef, where("courseName", "==", trimmedNewName), limit(1))),
            getDoc(oldPrefsRef),
            getDoc(newPrefsRef),
          ],
        );

        const batch = writeBatch(db);
        assessmentsSnapshot.forEach((assessmentDoc) => {
          batch.update(assessmentDoc.ref, { courseName: trimmedNewName });
        });

        if (oldPrefsDoc.exists()) {
          // A preferences doc outlives its course's last assessment, so one alone isn't a course
          const existing = sameNameSnapshot.empty ? undefined : newPrefsDoc.data();
          batch.set(newPrefsRef, mergeCoursePreferences(existing, oldPrefsDoc.data()));
          batch.delete(oldPrefsRef);
        }

        await batch.commit();

        onSuccess?.(trimmedOldName, trimmedNewName);
      } catch (err) {
        console.error("Error renaming course:", err);
        const errorMsg = "Couldn't rename the course. Try again.";
        setError(errorMsg);
        onError?.(errorMsg);
      } finally {
        setIsRenaming(false);
      }
    },
    [user, semesterId, onSuccess, onError],
  );

  return {
    renameCourse,
    isRenaming,
    error,
  };
};
