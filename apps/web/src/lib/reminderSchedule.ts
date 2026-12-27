/**
 * Pure date math on a user's stored time zone: the reminder cron (lib/notifications.ts) and the
 * calendar link (lib/calendarFeed.ts). Reminders go out at 9:30 in each user's own time zone.
 *
 * A reminder belongs to a target day, N calendar days before the due date. From 9:30 that day, in
 * the user's zone, runs send it until it has gone out or the work is due (lib/reminderCron.ts keeps
 * the record), so a missed run or work added close to its due date still gets one email. The only
 * module that imports the time zone library.
 *
 * With a school zone, a stored date and time are read in it and counted on the student's own days.
 */

import { TZDateMini } from "@date-fns/tz";
import { normalizeStatus } from "../constants/assessment";
import { isValidTimeZone, zonedMoment } from "../utils/timeZone";
import { RETRY_DELAY_MS } from "./reminderCron";
import { DEFAULT_DUE_TIME, parseDueDate, parseDueTime } from "./upload/normalize";

/** For users without a stored zone: no sign-in since sign-in started saving the zone. */
export const DEFAULT_TIME_ZONE = "America/Toronto";
const REMINDER_HOURS = 9;
const REMINDER_MINUTES = 30;
/** Records without a `dueDate` field were sent up to 2 days after their target day. */
const MAX_UNDATED_RECORD_LAG_DAYS = 2;

export interface ReminderAssessment {
  id: string;
  dueDate: unknown;
  dueTime?: unknown;
  status?: unknown;
  needsReview?: unknown;
}

export interface ReminderSettings {
  daysBefore: number;
  notifySubmitted: boolean;
}

export interface DueReminder {
  assessmentId: string;
  /** The local day the reminder belongs to (YYYY-MM-DD); its record ID ends with it. */
  targetDay: string;
  /** Calendar days from the user's local today to the due date, as the UI counts them. */
  daysUntilDue: number;
  dueDate: string;
  /** Padded 24-hour HH:MM. */
  dueTime: string;
  /** The due date and time where the student is, when the clock there differs from the school's. */
  local?: { dueDate: string; dueTime: string; zone: string };
}

/** A stored zone when it is a real one, else Toronto. */
export function resolveTimeZone(value: unknown): string {
  return isValidTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

/** A stored YYYY-MM-DD that is a real calendar day (the upload normalizer's check), else null. */
const storedDate = (value: unknown): string | null =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDueDate(value) : null;

// Calendar arithmetic on YYYY-MM-DD strings, done in UTC so no zone or DST gets involved.
const dayToUtc = (day: string): number => {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year, month - 1, date);
};
const addDays = (day: string, days: number): string =>
  new Date(dayToUtc(day) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string): number =>
  Math.round((dayToUtc(to) - dayToUtc(from)) / 86_400_000);

/** The calendar day it is in `timeZone` at `now`, as YYYY-MM-DD. */
function localDay(now: Date, timeZone: string): string {
  const local = new TZDateMini(now.getTime(), timeZone);
  const month = String(local.getMonth() + 1).padStart(2, "0");
  const date = String(local.getDate()).padStart(2, "0");
  return `${local.getFullYear()}-${month}-${date}`;
}

/** The instant of a wall-clock time on `day` in `timeZone` (a time skipped by DST moves later). */
function zonedInstant(day: string, hours: number, minutes: number, timeZone: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(new TZDateMini(year, month - 1, date, hours, minutes, timeZone).getTime());
}

/**
 * The instant of a real stored day and padded time: in the school's zone as the app reads it, or
 * without one in the student's.
 */
function storedInstant(
  day: string,
  time: string,
  timeZone: string,
  schoolTimeZone: string | null,
): Date {
  if (schoolTimeZone) return zonedMoment(day, time, schoolTimeZone);
  const [hours, minutes] = time.split(":").map(Number);
  return zonedInstant(day, hours, minutes, timeZone);
}

/**
 * The exact instant a stored due date and time fall on, or null when the date isn't a real stored
 * YYYY-MM-DD day. Missing or unreadable times default to 23:59.
 */
export function dueInstant(
  dueDate: unknown,
  dueTime: unknown,
  timeZone: string,
  schoolTimeZone: string | null = null,
): Date | null {
  const day = storedDate(dueDate);
  if (!day) return null;
  const time = parseDueTime(dueTime) ?? DEFAULT_DUE_TIME;
  return storedInstant(day, time, timeZone, schoolTimeZone);
}

/** What the student's clock shows at `instant`, when it isn't the stored date and time. */
function localDue(
  instant: Date,
  dueDate: string,
  dueTime: string,
  timeZone: string,
): DueReminder["local"] {
  if (zonedMoment(dueDate, dueTime, timeZone).getTime() === instant.getTime()) return undefined;
  const local = new TZDateMini(instant.getTime(), timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  const zone = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(instant)
    .find(({ type }) => type === "timeZoneName")!.value;
  return {
    dueDate: localDay(instant, timeZone),
    dueTime: `${pad(local.getHours())}:${pad(local.getMinutes())}`,
    zone,
  };
}

const reminderSlot = (day: string, timeZone: string): Date =>
  zonedInstant(day, REMINDER_HOURS, REMINDER_MINUTES, timeZone);

/** The reminders due at `now` for one user, soonest due first (records not yet checked). */
export function dueReminders({
  assessments,
  settings,
  timeZone,
  schoolTimeZone = null,
  now,
}: {
  assessments: ReminderAssessment[];
  settings: ReminderSettings;
  timeZone: string;
  schoolTimeZone?: string | null;
  now: Date;
}): DueReminder[] {
  const today = localDay(now, timeZone);
  const todaysSlotPassed = now.getTime() >= reminderSlot(today, timeZone).getTime();

  const reminders: DueReminder[] = [];
  for (const assessment of assessments) {
    if (assessment.needsReview) continue; // the date is a placeholder
    const status = typeof assessment.status === "string" ? normalizeStatus(assessment.status) : "";
    if (status === "Missed") continue;
    if (status === "Submitted" && !settings.notifySubmitted) continue;

    const dueDate = storedDate(assessment.dueDate);
    if (!dueDate) continue;
    const dueTime = parseDueTime(assessment.dueTime) ?? DEFAULT_DUE_TIME;
    const instant = storedInstant(dueDate, dueTime, timeZone, schoolTimeZone);
    if (now.getTime() >= instant.getTime()) continue;

    const local = schoolTimeZone ? localDue(instant, dueDate, dueTime, timeZone) : undefined;
    const day = local?.dueDate ?? dueDate;
    const targetDay = addDays(day, -settings.daysBefore);
    if (targetDay > today) continue;
    if (targetDay === today && !todaysSlotPassed) continue;

    reminders.push({
      assessmentId: assessment.id,
      targetDay,
      daysUntilDue: daysBetween(today, day),
      dueDate,
      dueTime,
      ...(local ? { local } : {}),
    });
  }
  const dueAt = ({ dueDate, dueTime }: DueReminder) => `${dueDate} ${dueTime}`;
  return reminders.sort((a, b) => dueAt(a).localeCompare(dueAt(b)));
}

/**
 * The due dates (YYYY-MM-DD, inclusive) whose reminder a run at `now` may send: from today in the
 * user's zone through `daysBefore` days on. The cron reads only the assessments due in this range;
 * `dueReminders` then decides which go out. Stored dates are the school's, which can be up to two
 * days from the user's, so a school zone turns those ends into its own days.
 */
export function reminderDueDates(
  timeZone: string,
  now: Date,
  daysBefore: number,
  schoolTimeZone: string | null = null,
): { from: string; to: string } {
  const today = localDay(now, timeZone);
  if (!schoolTimeZone) return { from: today, to: addDays(today, daysBefore) };
  const end = zonedInstant(addDays(today, daysBefore + 1), 0, 0, timeZone).getTime() - 1;
  return { from: localDay(now, schoolTimeZone), to: localDay(new Date(end), schoolTimeZone) };
}

/** Whether a stored record is about the assessment at this due date. */
export function recordCoversDueDate(
  record: { dueDate?: unknown; targetDay?: unknown; daysUntilDue?: unknown },
  dueDate: string,
): boolean {
  if (typeof record.dueDate === "string") return record.dueDate === dueDate;
  const targetDay = storedDate(record.targetDay);
  if (!targetDay) return false;
  if (typeof record.daysUntilDue !== "number" || !Number.isInteger(record.daysUntilDue)) {
    return false;
  }
  const lag = daysBetween(targetDay, dueDate) - record.daysUntilDue;
  return lag >= 0 && lag <= MAX_UNDATED_RECORD_LAG_DAYS;
}

/**
 * The `notifications/{id}` record for one reminder. Appends the due date when another date's
 * record already holds the base ID (both timing and due date shifted by the same number of days).
 */
export function reminderRecordId(
  uid: string,
  reminder: DueReminder,
  taken: ReadonlySet<string> = new Set(),
): string {
  const base = `${uid}_${reminder.assessmentId}_${reminder.targetDay}`;
  return taken.has(base) ? `${base}_${reminder.dueDate}` : base;
}

/**
 * When the cron should look at this user again (their `nextReminderAt`): the next 9:30 in their
 * zone after `now`, or sooner while a failed or held send waits for its retry.
 */
export function nextReminderRun(timeZone: string, now: Date, retryPending = false): Date {
  const today = localDay(now, timeZone);
  const todaysSlot = reminderSlot(today, timeZone);
  const nextSlot =
    todaysSlot.getTime() > now.getTime() ? todaysSlot : reminderSlot(addDays(today, 1), timeZone);
  if (!retryPending) return nextSlot;
  return new Date(Math.min(nextSlot.getTime(), now.getTime() + RETRY_DELAY_MS));
}
