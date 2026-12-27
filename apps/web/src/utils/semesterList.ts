import type { TabType } from "../contexts/TabContext";
import { semesterToOpen, type SemesterSortFields } from "./semesterOrder";

export type SemesterListState = "loading" | "failed" | "ready";

/**
 * Whether a semester list read is ready to show, still waiting for the server, or failed.
 * An empty or partial cache answer waits until the server confirms or is out of reach.
 */
export function semesterListState(read: {
  ids: readonly string[];
  /** Only the cache has answered so far. */
  isUnconfirmed: boolean;
  isOutOfReach: boolean;
  urlSemesterId?: string;
}): SemesterListState {
  if (!read.isUnconfirmed) return "ready";
  if (read.ids.length === 0) return read.isOutOfReach ? "failed" : "loading";
  if (read.urlSemesterId && !read.ids.includes(read.urlSemesterId)) {
    return read.isOutOfReach ? "ready" : "loading";
  }
  return "ready";
}

/** Where a new semester opens: still on Add for a student who was about to upload, else Overview. */
export const newSemesterPath = (semesterId: string, tab: TabType): string =>
  `/dashboard/${semesterId}/${tab === "add" ? "add" : "overview"}`;

/**
 * Whether to open a semester just added. Without the server, a page whose code isn't loaded falls
 * back to a full load, which replaces the app with the browser's offline page. `isOnline` catches a
 * connection lost after the server took the semester.
 */
export const canOpenNewSemester = (added: {
  /** Only this device has it: the server couldn't be reached. */
  isWaiting: boolean;
  isOnline: boolean;
}): boolean => !added.isWaiting && added.isOnline;

/** Whether another semester has this name; case and the spaces around the new name don't count. */
export const isSemesterNameTaken = (
  semesters: readonly { id: string; name?: unknown }[],
  name: string,
  exceptId?: string,
): boolean => {
  const normalized = name.trim().toLowerCase();
  return semesters.some(
    (semester) =>
      semester.id !== exceptId &&
      typeof semester.name === "string" &&
      semester.name.toLowerCase() === normalized,
  );
};

/**
 * The semester to offer when the URL names one that isn't in the list, or null when the URL names
 * none, matches a semester, or the account has no semesters yet.
 */
export function missingSemesterFallback<T extends SemesterSortFields>(
  semesters: readonly T[],
  urlSemesterId: string | undefined,
  lastOpenedId: string | null,
): T | null {
  if (!urlSemesterId || semesters.length === 0) return null;
  if (semesters.some((semester) => semester.id === urlSemesterId)) return null;
  return semesterToOpen(semesters, lastOpenedId);
}
