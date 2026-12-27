import type { User } from "firebase/auth";
import { deleteField, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firestore";
import { getAssessmentDocRef } from "../lib/firebaseUtils";
import { moveStep } from "../lib/upload/moved";
import type { MovedAssessment } from "../types/upload";

/**
 * Puts each saved assessment on the outline's date and deletes the upload's copy. Gives back the
 * IDs that are on the new date.
 */
export async function moveAssessments(
  user: User,
  semesterId: string,
  moves: readonly MovedAssessment[],
): Promise<Set<string>> {
  // With an expired ID token offline, Firestore's transaction error check throws on the auth
  // error code and the promise never settles. Reading the token first rejects cleanly.
  await user.getIdToken();

  return runTransaction(db, async (transaction) => {
    const pairs = await Promise.all(
      moves.map(async (move) => {
        const savedRef = getAssessmentDocRef(user.uid, semesterId, move.id);
        const copyRef = getAssessmentDocRef(user.uid, semesterId, move.copy.id);
        const [saved, copy] = await Promise.all([
          transaction.get(savedRef),
          transaction.get(copyRef),
        ]);
        return { move, savedRef, copyRef, saved, copy };
      }),
    );

    const movedIds = new Set<string>();
    for (const { move, savedRef, copyRef, saved, copy } of pairs) {
      const step = moveStep(
        move,
        saved.exists() ? saved.data() : undefined,
        copy.exists() ? copy.data() : undefined,
      );
      if (step === "done") {
        movedIds.add(move.id);
        continue;
      }
      if (step !== "write") continue;

      transaction.update(savedRef, {
        dueDate: move.to.dueDate,
        ...(move.to.dueTime === move.from.dueTime ? {} : { dueTime: move.to.dueTime }),
        ...(move.from.dueDate === null
          ? { needsReview: deleteField(), dateAsWritten: deleteField() }
          : {}),
        updatedAt: serverTimestamp(),
      });
      if (copy.exists()) transaction.delete(copyRef);
      movedIds.add(move.id);
    }

    return movedIds;
  });
}
