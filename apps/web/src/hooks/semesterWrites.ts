import { addDoc, getDocs, updateDoc, writeBatch } from "firebase/firestore";
import {
  getAssessmentsRef,
  getCoursePreferencesRef,
  getSemesterDocRef,
  getSemestersRef,
} from "../lib/firebaseUtils";
import { db } from "../lib/firestore";
import { isSemesterNameTaken } from "../utils/semesterList";
import { nextSemesterOrder, semesterFromDoc } from "../utils/semesterOrder";

/**
 * Client Firestore writes for semesters, shared by Manage semesters and onboarding.
 * Imports Firestore, so it stays out of _app's import graph.
 */

async function readSemesters(uid: string) {
  const snapshot = await getDocs(getSemestersRef(uid));
  return snapshot.docs.map((docSnap) => semesterFromDoc(docSnap.id, docSnap.data()));
}

/** The new semester's ID, or null when the name is taken. */
export async function createSemester(uid: string, name: string): Promise<string | null> {
  const trimmed = name.trim();
  const semesters = await readSemesters(uid);
  if (isSemesterNameTaken(semesters, trimmed)) return null;

  const docRef = await addDoc(getSemestersRef(uid), {
    name: trimmed,
    createdAt: new Date(),
    order: nextSemesterOrder(semesters),
  });
  return docRef.id;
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

  await updateDoc(getSemesterDocRef(uid, semesterId), {
    name: trimmed,
    updatedAt: new Date(),
  });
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

export function saveSemesterOrder(uid: string, semesterIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  semesterIds.forEach((semesterId, index) => {
    batch.update(getSemesterDocRef(uid, semesterId), { order: index });
  });
  return batch.commit();
}

/** `beforeDelete` runs once everything is read, right before the batch is sent. */
export async function deleteSemester(
  uid: string,
  semesterId: string,
  beforeDelete?: () => Promise<unknown>,
): Promise<void> {
  const [assessments, preferences] = await Promise.all([
    getDocs(getAssessmentsRef(uid, semesterId)),
    getDocs(getCoursePreferencesRef(uid, semesterId)),
  ]);

  const batch = writeBatch(db);
  batch.delete(getSemesterDocRef(uid, semesterId));
  assessments.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  preferences.docs.forEach((docSnap) => batch.delete(docSnap.ref));

  if (beforeDelete) await beforeDelete();
  await batch.commit();
}
