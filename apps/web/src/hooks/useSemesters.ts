import { useEffect, useMemo, useState } from "react";
import { User } from "firebase/auth";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firestore";
import { Semester } from "@/types/semester";
import { getLastSemesterId, rememberSemester } from "@/utils/lastSemester";
import { semesterFromDoc, semesterToOpen, sortSemesters } from "@/utils/semesterOrder";
import { semestersUnread } from "@/utils/semesterList";

/**
 * Live semester list for the user, in the switcher's order (`sortSemesters`, which also lists
 * the semesters that have no `order`).
 *
 * The active semester derives synchronously: the URL's semester id when given, else the one
 * `semesterToOpen` picks. Opening a semester by its URL remembers it in this browser. No selection
 * state exists outside the URL.
 */
export function useSemesters(user: User | null, forceSemesterId?: string) {
  const [semesters, setSemesters] = useState<Semester[]>([]);
  // The list's last answer and whose it is, so signing in counts as loading until the first one
  const [answer, setAnswer] = useState<{ uid: string; failed: boolean } | null>(null);
  const current = user && answer?.uid === user.uid ? answer : null;
  const isLoading = user !== null && current === null;
  // A listener that stops later leaves the semesters it had, and those still show
  const failed = current?.failed === true && semesters.length === 0;

  if (!user && semesters.length > 0) setSemesters([]);

  useEffect(() => {
    if (!user) return;

    const semColRef = collection(db, "users", user.uid, "semesters");
    let serverAnswered = false;

    // A server that confirms an empty list changes only metadata, and that must clear the failure
    const unsubscribe = onSnapshot(
      semColRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!snapshot.metadata.fromCache) serverAnswered = true;
        const sorted = sortSemesters(
          snapshot.docs.map((docSnap) => semesterFromDoc(docSnap.id, docSnap.data())),
        );
        setSemesters(sorted.map(({ id, name, createdAt }) => ({ id, name, createdAt })));
        setAnswer({
          uid: user.uid,
          failed: semestersUnread({
            empty: snapshot.empty,
            fromCache: snapshot.metadata.fromCache,
            serverAnswered,
          }),
        });
      },
      (error) => {
        console.error("Error listening to semesters:", error);
        setAnswer({ uid: user.uid, failed: true });
      },
    );

    return () => unsubscribe();
  }, [user]);

  const uid = user?.uid ?? null;
  // Read when the user or the URL changes, not on every render: another tab writes it too, and this
  // page would jump to that tab's semester
  const lastOpenedId = useMemo(
    () => (uid && !forceSemesterId ? getLastSemesterId(uid) : null),
    [uid, forceSemesterId],
  );
  const activeSemester = forceSemesterId
    ? (semesters.find((sem) => sem.id === forceSemesterId) ?? null)
    : semesterToOpen(semesters, lastOpenedId);

  // Only a semester the URL names and the list holds. While loading, the list can still be the last
  // account's
  const openedId = forceSemesterId && !isLoading ? (activeSemester?.id ?? null) : null;
  useEffect(() => {
    if (uid && openedId) rememberSemester(uid, openedId);
  }, [uid, openedId]);

  return { semesters, setSemesters, isLoading, failed, activeSemester };
}
