import { useEffect, useState } from "react";
import { User } from "firebase/auth";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firestore";
import { Semester } from "@/types/semester";
import { semesterFromDoc, sortSemesters } from "@/utils/semesterOrder";

/**
 * Live semester list for the user, in the switcher's order (`sortSemesters`, which also lists
 * the semesters that have no `order`).
 *
 * The active semester derives synchronously: the URL's semester id when given,
 * else the first semester. No selection state exists outside the URL.
 */
export function useSemesters(user: User | null, forceSemesterId?: string) {
  const [semesters, setSemesters] = useState<Semester[]>([]);
  // Whose semesters are in, so signing in counts as loading until the first snapshot
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const isLoading = user !== null && loadedFor !== user.uid;

  useEffect(() => {
    if (!user) {
      setSemesters([]);
      return;
    }

    const semColRef = collection(db, "users", user.uid, "semesters");

    const unsubscribe = onSnapshot(
      semColRef,
      (snapshot) => {
        const sorted = sortSemesters(
          snapshot.docs.map((docSnap) => semesterFromDoc(docSnap.id, docSnap.data())),
        );
        setSemesters(sorted.map(({ id, name }) => ({ id, name })));
        setLoadedFor(user.uid);
      },
      (error) => {
        console.error("Error listening to semesters:", error);
        setLoadedFor(user.uid);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const activeSemester = forceSemesterId
    ? (semesters.find((sem) => sem.id === forceSemesterId) ?? null)
    : (semesters[0] ?? null);

  return { semesters, setSemesters, isLoading, activeSemester };
}
