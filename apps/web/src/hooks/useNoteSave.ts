import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import { getAssessmentDocRef } from "../lib/firebaseUtils";
import { db } from "../lib/firestore";
import type { Assessment } from "../types/assessment";
import type { UnsavedNote } from "../utils/notes";
import { createNoteSaves, type NoteSaveState } from "./noteSaves";
import { track } from "./pendingWrites";

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// One for the whole page, so a note's text outlives its editor
const noteSaves = createNoteSaves({
  read: async (path) => {
    // Falls back to the cache offline and rejects on a miss, so "can't tell" is never "deleted"
    const snap = await getDoc(doc(db, path));
    return snap.exists() ? snap.data() : undefined;
  },
  write: (path, notes) => track(updateDoc(doc(db, path), { notes, updatedAt: new Date() })),
  onChange: () => listeners.forEach((listener) => listener()),
});

export const flushNotes = noteSaves.flush;
export const retryNotes = noteSaves.retry;
export const hasRefusedNotes = noteSaves.hasRefused;

/** One note's saves, while its editor is mounted. `isShown`: its tab is the open one. */
export function useNoteSave(assessment: Assessment, semesterId: string, isShown: boolean) {
  const { user } = useAuth();
  const uid = user?.uid;
  const id = assessment.id;
  const path = uid && id ? getAssessmentDocRef(uid, semesterId, id).path : null;

  // Read when the note opens, never a reason to close and open it again
  const latest = useRef(assessment);
  useEffect(() => {
    latest.current = assessment;
  }, [assessment]);

  useEffect(() => {
    if (!path || !id || !isShown) return;
    const { assignmentName, courseName, notes } = latest.current;
    noteSaves.open(path, {
      semesterId,
      assessmentId: id,
      name: assignmentName,
      courseName,
      savedNotes: notes || null,
    });
    return () => noteSaves.close(path);
  }, [path, id, semesterId, isShown]);

  const status = useSyncExternalStore(
    subscribe,
    () => (path ? noteSaves.statusOf(path) : "idle"),
    () => "idle" as const,
  );
  const save = useCallback(
    (notes: string | null) => {
      if (path) noteSaves.edit(path, notes);
    },
    [path],
  );

  return { status, save, flush: flushNotes };
}

export function useNoteSaveState(): NoteSaveState {
  return useSyncExternalStore(subscribe, noteSaves.state, noteSaves.state);
}

/** The semester's refused notes by assessment ID, forgetting those whose assessment is deleted. */
export function useUnsavedNotes(
  semesterId: string,
  assessments: readonly Assessment[],
): ReadonlyMap<string, UnsavedNote> {
  const { refused } = useNoteSaveState();

  // Only an ID that was here before counts as deleted: a list that comes back partly loaded must
  // not throw text away
  const lastIds = useRef<readonly string[]>([]);
  useEffect(() => {
    const ids = assessments.flatMap(({ id }) => id ?? []);
    noteSaves.drop(
      semesterId,
      lastIds.current.filter((id) => !ids.includes(id)),
    );
    lastIds.current = ids;
  }, [semesterId, assessments]);

  return useMemo(
    () =>
      new Map(
        refused
          .filter((note) => note.semesterId === semesterId)
          .map((note) => [note.assessmentId, note]),
      ),
    [refused, semesterId],
  );
}
