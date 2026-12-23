import { collection, getDocs } from "firebase/firestore";
import { db } from "../lib/firestore";
import { getLastSemesterId } from "../utils/lastSemester";
import { semesterFromDoc, semesterToOpen, sortSemesters } from "../utils/semesterOrder";

/**
 * The ID of the semester `/dashboard` opens (`semesterToOpen`), or null with none. `/dashboard`
 * loads this with `import()` once the user doc is in, so the page itself doesn't ship Firestore.
 */
export async function semesterIdToOpen(userId: string): Promise<string | null> {
  const snapshot = await getDocs(collection(db, "users", userId, "semesters"));
  const semesters = sortSemesters(
    snapshot.docs.map((docSnap) => semesterFromDoc(docSnap.id, docSnap.data())),
  );
  return semesterToOpen(semesters, getLastSemesterId(userId))?.id ?? null;
}
