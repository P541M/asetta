import type { DocumentData } from "firebase/firestore";
import type { OnboardingUserData } from "../types/onboarding";
import { storedDate } from "./dateUtils";
import { sameClock, validTimeZone } from "./timeZone";

/** Reads of the user doc (`users/{uid}`) and the rules for what sign-in and onboarding write. */

export interface OnboardingStatus {
  hasCompletedOnboarding: boolean;
  onboardingCompletedAt?: Date;
  isNewUser: boolean;
  needsOnboarding: boolean;
}

export interface DisplayPreferences {
  showDaysTillDue: boolean;
  showWeight: boolean;
  showNotes: boolean;
}

export const DEFAULT_DISPLAY_PREFERENCES: DisplayPreferences = {
  showDaysTillDue: true,
  showWeight: true,
  showNotes: true,
};

/** Why the signed-in user's doc couldn't be loaded: no connection, or anything else. */
export type UserDocError = "offline" | "failed";

export interface UserDocUpdate {
  data: DocumentData | undefined;
  error: UserDocError | null;
}

/**
 * Sorts an error from Firestore or from the ID token it needs: both have a code for no
 * connection.
 */
export function userDocErrorKind(error: unknown): UserDocError {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
  return code === "unavailable" || code === "auth/network-request-failed" ? "offline" : "failed";
}

/**
 * Whether a cached user doc can be reported before the server answers. An unfinished doc might
 * have been finished on another device, so reporting it early would send the student back to
 * onboarding.
 */
export function canUseCachedUserDoc(data: DocumentData | undefined): boolean {
  return data?.hasCompletedOnboarding === true;
}

/** Onboarding status from the user doc's data; `undefined` is a doc that doesn't exist yet. */
export function onboardingStatusFromUserDoc(data: DocumentData | undefined): OnboardingStatus {
  if (!data) {
    return {
      hasCompletedOnboarding: false,
      onboardingCompletedAt: undefined,
      isNewUser: true,
      needsOnboarding: true,
    };
  }

  const hasCompletedOnboarding = data.hasCompletedOnboarding ?? false;
  const onboardingCompletedAt = data.onboardingCompletedAt?.toDate();

  const isNewUser = !hasCompletedOnboarding && !onboardingCompletedAt;

  return {
    hasCompletedOnboarding,
    onboardingCompletedAt,
    isNewUser,
    needsOnboarding: !hasCompletedOnboarding,
  };
}

export function shouldRedirectToOnboarding(onboardingStatus: OnboardingStatus | null): boolean {
  if (!onboardingStatus) {
    return false;
  }

  return onboardingStatus.needsOnboarding;
}

/**
 * Whether a path stays inside the app. It is resolved the way a browser does it, because browsers
 * drop tabs and read "\" as "/": "/<tab>/example.com" looks like a path and opens another site.
 */
function isAppPath(path: string | null): path is string {
  if (!path?.startsWith("/")) return false;
  const app = "https://app.invalid";
  try {
    return new URL(path, app).origin === app;
  } catch {
    return false;
  }
}

/**
 * Where sign-in and sign-up go once the user doc is in: onboarding for an account that hasn't
 * finished it, the requested app path for a finished account, or the dashboard without one. A
 * doc that couldn't be read has no status and goes to the dashboard too, which shows the error
 * screen: never to onboarding over an account it can't read. A request for onboarding itself is
 * ignored: only the account's status opens it, or a finished account would set up again.
 */
export function pathAfterAuth(
  onboardingStatus: OnboardingStatus | null,
  requestedPath: string | null = null,
): string {
  if (shouldRedirectToOnboarding(onboardingStatus)) {
    return "/onboarding";
  }

  const asksForOnboarding = requestedPath?.split(/[?#]/)[0] === "/onboarding";
  return isAppPath(requestedPath) && !asksForOnboarding ? requestedPath : "/dashboard";
}

/** Display preferences from the user doc's data, defaulting each one that isn't set. */
export function displayPreferencesFromUserDoc(data: DocumentData | undefined): DisplayPreferences {
  if (!data) return DEFAULT_DISPLAY_PREFERENCES;
  return {
    showDaysTillDue: data.showDaysTillDue ?? true,
    showWeight: data.showWeight ?? true,
    showNotes: data.showNotes ?? true,
  };
}

/** What the app shows of the account: the name in the greeting and the avatar, the institution. */
export interface UserProfile {
  displayName: string;
  institution: string;
}

export function profileFromUserDoc(data: DocumentData | undefined): UserProfile {
  return { displayName: data?.displayName || "", institution: data?.institution || "" };
}

/** The reminder choices Settings edits. */
export interface NotificationSettings {
  emailNotifications: boolean;
  notificationDaysBefore: number;
  email: string;
  notifySubmittedAssessments: boolean;
}

/**
 * Whether the student gets reminders. The reminder run needs both fields, and some older docs
 * have only the first, so a switch that read it alone would show reminders that never come.
 */
const remindersOn = (data: DocumentData | undefined): boolean =>
  data?.emailNotifications === true && data?.hasConsentedToNotifications === true;

export function notificationSettingsFromUserDoc(
  data: DocumentData | undefined,
): NotificationSettings {
  return {
    emailNotifications: remindersOn(data),
    notificationDaysBefore: data?.notificationDaysBefore ?? 1,
    email: data?.email || "",
    notifySubmittedAssessments: data?.notifySubmittedAssessments ?? true,
  };
}

/**
 * The notification address the student confirmed through its link. Only the server writes
 * it; reminders go to the chosen address once it matches this one (utils/notificationEmail.ts).
 */
export function verifiedEmailFromUserDoc(data: DocumentData | undefined): string | null {
  return typeof data?.verifiedEmail === "string" ? data.verifiedEmail : null;
}

/** The zone due times are read in, or null to read them on the device's clock. */
export function schoolTimeZoneFromUserDoc(data: DocumentData | undefined): string | null {
  return validTimeZone(data?.schoolTimeZone);
}

/** The zone the device was in before it changed, while the school's is still to be asked. */
export function previousTimeZoneFromUserDoc(data: DocumentData | undefined): string | null {
  return validTimeZone(data?.previousTimeZone);
}

const localDay = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/**
 * The `lastLogin` a sign-in writes to an existing user doc, or null when it writes none: at most
 * once per local calendar day, so most page loads write nothing.
 */
export function lastLoginToWrite(stored: unknown, now: Date): Date | null {
  const last = storedDate(stored);
  const sameDay =
    last !== null && !Number.isNaN(last.getTime()) && localDay(last) === localDay(now);
  return sameDay ? null : now;
}

/**
 * The browser's zone when sign-in should save it on an existing user doc (missing or changed),
 * else null. Saving it also sets `nextReminderAt`, so the reminder cron reschedules.
 */
export function timeZoneToWrite(stored: unknown, browserZone: string | null): string | null {
  return browserZone && browserZone !== stored ? browserZone : null;
}

/**
 * The zone the device is leaving, kept so the app can ask which one is the school's; else null.
 * The earliest is kept, so a second move still asks about where the student started.
 */
export function previousTimeZoneToWrite(
  stored: DocumentData,
  newZone: string,
  now: Date,
): string | null {
  if (schoolTimeZoneFromUserDoc(stored) || previousTimeZoneFromUserDoc(stored)) return null;
  const before = validTimeZone(stored.timeZone);
  return before && !sameClock(before, newZone, now) ? before : null;
}

/** The notification choices onboarding starts from: what the user doc holds. */
export function onboardingChoicesFromUserDoc(data: DocumentData | undefined): OnboardingUserData {
  return {
    hasConsentedToNotifications: data?.hasConsentedToNotifications || false,
    emailNotifications: remindersOn(data),
    notificationDaysBefore: data?.notificationDaysBefore || 1,
    email: data?.email || "",
  };
}

/** The notification choices finishing onboarding writes, each with its default. */
export function onboardingChoicesToWrite(userData: OnboardingUserData) {
  return {
    hasConsentedToNotifications: userData.hasConsentedToNotifications || false,
    emailNotifications: userData.emailNotifications ?? false,
    notificationDaysBefore: userData.notificationDaysBefore || 1,
    email: userData.email || "",
  };
}

/**
 * Everything the app reads from the user doc. A report that changes none of it is dropped
 * (isSameUserDocUpdate), so a field a screen starts to read has to be added here.
 */
export function userDocValues(data: DocumentData | undefined) {
  return {
    onboardingStatus: onboardingStatusFromUserDoc(data),
    profile: profileFromUserDoc(data),
    displayPreferences: displayPreferencesFromUserDoc(data),
    notificationSettings: notificationSettingsFromUserDoc(data),
    onboardingChoices: onboardingChoicesFromUserDoc(data),
    verifiedEmail: verifiedEmailFromUserDoc(data),
    schoolTimeZone: schoolTimeZoneFromUserDoc(data),
    previousTimeZone: previousTimeZoneFromUserDoc(data),
  };
}

/**
 * Whether two reports look the same to the app. Not a comparison of the docs: a pending
 * serverTimestamp() reads as null until the server confirms it, so nextReminderAt differs
 * between the two reports of one save.
 */
export function isSameUserDocUpdate(a: UserDocUpdate, b: UserDocUpdate): boolean {
  return (
    a.error === b.error &&
    JSON.stringify(userDocValues(a.data)) === JSON.stringify(userDocValues(b.data))
  );
}
