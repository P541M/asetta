import {
  doc,
  getCountFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  getAssessmentsRef,
  getCoursePreferencesRef,
  getSemesterDocRef,
  getSemestersRef,
} from "../lib/firebaseUtils";
import { db } from "../lib/firestore";
import { isSemesterNameTaken } from "../utils/semesterList";
import { nextSemesterOrder, semesterFromDoc } from "../utils/semesterOrder";
import { settle } from "./pendingWrites";

/**
 * Client Firestore writes for semesters, shared by Manage semesters and onboarding.
 * Imports Firestore, so it stays out of _app's import graph.
 */

async function readSemesters(uid: string) {
  const snapshot = await getDocs(getSemestersRef(uid));
  return snapshot.docs.map((docSnap) => semesterFromDoc(docSnap.id, docSnap.data()));
}

/**
 * The new semester's ID, or null when the name is taken. `onWaiting` runs first when the server
 * couldn't be reached, so the semester is only on this device.
 */
export async function createSemester(
  uid: string,
  name: string,
  onWaiting?: () => void,
): Promise<string | null> {
  const trimmed = name.trim();
  const semesters = await readSemesters(uid);
  if (isSemesterNameTaken(semesters, trimmed)) return null;

  const ref = doc(getSemestersRef(uid));
  const outcome = await settle(
    setDoc(ref, {
      name: trimmed,
      createdAt: new Date(),
      order: nextSemesterOrder(semesters),
    }),
    ref,
  );
  if (outcome === "waiting") onWaiting?.();
  return ref.id;
}

/** False when another semester has the name. */
export async function renameSemester(
  uid: string,
  semesterId: string,
  name: string,
): Promise<boolean> {
  const trimmed = name.trim();
  const semesters = await readSemesters(uid);
  if (isSemesterNameTaken(semesters, trimmed, semesterId)) return false;

  const ref = getSemesterDocRef(uid, semesterId);
  await settle(
    updateDoc(ref, {
      name: trimmed,
      updatedAt: new Date(),
    }),
    ref,
  );
  return true;
}

/**
 * Creates onboarding's semester, or renames it when the student comes back to it. Returns its ID,
 * or null when another semester has the name. An unchanged name isn't written.
 */
export async function saveOnboardingSemester(
  uid: string,
  name: string,
  createdId?: string,
  savedName?: string,
): Promise<string | null> {
  if (!createdId) return createSemester(uid, name);
  if (name.trim() === savedName) return createdId;
  return (await renameSemester(uid, createdId, name)) ? createdId : null;
}

export async function saveSemesterOrder(uid: string, semesterIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  const updatedAt = new Date();
  semesterIds.forEach((semesterId, index) => {
    batch.update(getSemesterDocRef(uid, semesterId), { order: index, updatedAt });
  });
  await settle(batch.commit(), "the semester order");
}

/** For the question before a delete. Asks the server, so it fails offline. */
export async function countAssessments(uid: string, semesterId: string): Promise<number> {
  const snapshot = await getCountFromServer(getAssessmentsRef(uid, semesterId));
  return snapshot.data().count;
}

/** `beforeDelete` runs once everything is read, right before the batch is sent. */
export async function deleteSemester(
  uid: string,
  semesterId: string,
  beforeDelete?: () => Promise<unknown>,
): Promise<void> {
  // From the server, so an incomplete offline cache can't leave subcollection docs behind
  const [assessments, preferences] = await Promise.all([
    getDocsFromServer(getAssessmentsRef(uid, semesterId)),
    getDocsFromServer(getCoursePreferencesRef(uid, semesterId)),
  ]);

  const batch = writeBatch(db);
  batch.delete(getSemesterDocRef(uid, semesterId));
  assessments.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  preferences.docs.forEach((docSnap) => batch.delete(docSnap.ref));

  if (beforeDelete) await beforeDelete();
  await settle(batch.commit(), "a semester");
}
