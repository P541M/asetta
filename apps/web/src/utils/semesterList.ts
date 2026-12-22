import type { TabType } from "../contexts/TabContext";

interface SemesterListRead {
  empty: boolean;
  fromCache: boolean;
  /** The server has answered this listener at least once. */
  serverAnswered: boolean;
}

/**
 * Whether an empty list only means it couldn't be read. Offline, Firestore answers from its cache,
 * which is empty on a new page, so only the server can say there are no semesters.
 */
export const semestersUnread = ({ empty, fromCache, serverAnswered }: SemesterListRead): boolean =>
  empty && fromCache && !serverAnswered;

/** Where a new semester opens: still on Add for a student who was about to upload, else Overview. */
export const newSemesterPath = (semesterId: string, tab: TabType): string =>
  `/dashboard/${semesterId}/${tab === "add" ? "add" : "overview"}`;
