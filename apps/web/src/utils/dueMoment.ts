import type { Assessment } from "../types/assessment";
import { dateString, END_OF_DAY, formatDue, parseLocalDateTime } from "./dateUtils";
import { zonedMoment } from "./timeZone";

type Due = Pick<Assessment, "dueDate" | "dueTime" | "dueAt">;

const MAX_MOMENTS = 2000;
// Reading a time in a zone is slow enough to notice over a list, which is read on every save
const moments = new Map<string, Date>();

/** Gives a dated assessment the moment it is due in the school's zone. */
export function inSchoolZone<T extends Due & Pick<Assessment, "needsReview">>(
  due: T,
  zone: string | null,
): T {
  // A flagged assessment's date is a placeholder
  if (!zone || due.needsReview) return due;
  const key = `${zone} ${due.dueDate} ${due.dueTime}`;
  let dueAt = moments.get(key);
  if (!dueAt) {
    dueAt = zonedMoment(due.dueDate, due.dueTime, zone);
    if (Number.isNaN(dueAt.getTime())) return due;
    if (moments.size >= MAX_MOMENTS) moments.clear();
    moments.set(key, dueAt);
  }
  return { ...due, dueAt };
}

export const dueMoment = (due: Due): Date =>
  due.dueAt ?? parseLocalDateTime(due.dueDate, due.dueTime);

/** Whether it is due at another time on this device's clock than the one stored. */
export const isElsewhere = (due: Due): boolean =>
  due.dueAt !== undefined &&
  due.dueAt.getTime() !== parseLocalDateTime(due.dueDate, due.dueTime).getTime();

/** The day it is due on this device's calendar (YYYY-MM-DD). */
export const dueDay = (due: Due): string =>
  isElsewhere(due) ? dateString(dueMoment(due)) : due.dueDate;

/** "Oct 15, 8:59 PM PDT": as formatDue, naming the zone when the time isn't the stored one. */
export function dueText(due: Due, withTime: boolean, now: Date): string {
  if (!isElsewhere(due)) return formatDue(due.dueDate, withTime ? due.dueTime : null, now);
  const moment = dueMoment(due);
  return moment.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    ...(moment.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
    ...(withTime ? { hour: "numeric", minute: "numeric", timeZoneName: "short" } : {}),
  });
}

/** The time alone, or null for the end of a day on this clock, which nearly all are. */
export function dueTimeText(due: Due, withZone = true): string | null {
  const elsewhere = isElsewhere(due);
  if (!elsewhere && due.dueTime === END_OF_DAY) return null;
  return dueMoment(due).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...(elsewhere && withZone ? { timeZoneName: "short" } : {}),
  });
}
