import { getFromLocalStorage, removeFromLocalStorage, setToLocalStorage } from "./localStorage";

/**
 * The semester each account last opened in this browser. The uid is in the key, so students who
 * share a browser don't change each other's. It outlives signing out, so signing in opens it again.
 */
const keyFor = (uid: string) => `lastSemester:${uid}`;

export const getLastSemesterId = (uid: string): string | null =>
  getFromLocalStorage<string | null>(keyFor(uid), null);

export const rememberSemester = (uid: string, semesterId: string): void =>
  setToLocalStorage(keyFor(uid), semesterId);

export const forgetLastSemester = (uid: string): void => removeFromLocalStorage(keyFor(uid));
