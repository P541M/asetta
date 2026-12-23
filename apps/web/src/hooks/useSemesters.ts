import { useEffect, useState } from "react";
import { User } from "firebase/auth";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firestore";
import { Semester } from "@/types/semester";
import { semesterFromDoc, sortSemesters } from "@/utils/semesterOrder";
import { semestersUnread } from "@/utils/semesterList";

/**
 * Live semester list for the user, in the switcher's order (`sortSemesters`, which also lists
 * the semesters that have no `order`).
 *
 * The active semester derives synchronously: the URL's semester id when given,
 * else the first semester. No selection state exists outside the URL.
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
        setSemesters(sorted.map(({ id, name }) => ({ id, name })));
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

  const activeSemester = forceSemesterId
    ? (semesters.find((sem) => sem.id === forceSemesterId) ?? null)
    : (semesters[0] ?? null);

  return { semesters, setSemesters, isLoading, failed, activeSemester };
}
