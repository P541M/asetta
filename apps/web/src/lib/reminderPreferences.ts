import type { DocumentData } from "firebase-admin/firestore";
import { isValidEmail } from "../utils/validation";
import type { ReminderSettings } from "./reminderSchedule";

/** What a run needs from a student who gets reminders. */
export interface ReminderPreferences extends ReminderSettings {
  email: string;
}

/** The student's reminder settings, or null when they get no reminders. */
export function reminderPreferences(userData: DocumentData): ReminderPreferences | null {
  const { emailNotifications, hasConsentedToNotifications, notificationDaysBefore, email } =
    userData;
  if (emailNotifications !== true || hasConsentedToNotifications !== true) return null;
  if (
    typeof notificationDaysBefore !== "number" ||
    notificationDaysBefore < 1 ||
    notificationDaysBefore > 30
  ) {
    return null;
  }
  if (typeof email === "string" && !isValidEmail(email)) return null;
  const address = String(email || "").trim();
  if (!address) return null;
  return {
    email: address,
    // NaN passes both range checks
    daysBefore: notificationDaysBefore || 1,
    // Older user docs lack the field, and absent means opted in
    notifySubmitted: userData.notifySubmittedAssessments !== false,
  };
}
