import { updateProfile, type User } from "firebase/auth";
import { deleteField, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, getUserDocRef } from "../lib/firestore";
import type { OnboardingUserData } from "../types/onboarding";
import {
  onboardingChoicesToWrite,
  type DisplayPreferences,
  type NotificationSettings,
  type UserProfile,
} from "../utils/userDoc";
import { answerInTime } from "./connection";
import { settle, track } from "./pendingWrites";
import type { WriteOutcome } from "./saveTracker";

/**
 * What Settings and onboarding write to the user doc. A saved value comes back through useAuth's
 * live doc, which shows a local write at once and reverts one the server refuses. This module
 * imports Firestore, so it stays out of _app's import graph.
 */

/** The display name is Auth's as well as the doc's, so a change goes to both. */
export async function saveProfile(user: User, profile: UserProfile): Promise<WriteOutcome> {
  if (profile.displayName !== (user.displayName || "")) {
    await updateProfile(user, { displayName: profile.displayName });
  }
  const ref = getUserDocRef(user.uid);
  return settle(updateDoc(ref, { ...profile, updatedAt: new Date() }), ref);
}

export async function saveDisplayPreference(
  uid: string,
  field: keyof DisplayPreferences,
  value: boolean,
): Promise<void> {
  const ref = getUserDocRef(uid);
  await settle(updateDoc(ref, { [field]: value, updatedAt: new Date() }), ref);
}

export function saveNotificationSettings(
  uid: string,
  settings: NotificationSettings,
): Promise<WriteOutcome> {
  const ref = getUserDocRef(uid);
  return settle(
    updateDoc(ref, {
      ...settings,
      // Consent mirrors the notifications toggle (one decision, stored in both fields)
      hasConsentedToNotifications: settings.emailNotifications,
      // The reminder cron looks at this user at its next run, so a change after 9:30 applies today
      nextReminderAt: serverTimestamp(),
      updatedAt: new Date(),
    }),
    ref,
  );
}

/** Null goes back to reading due times on the device's clock. Either way there is nothing left to ask. */
export function saveSchoolTimeZone(uid: string, zone: string | null): Promise<WriteOutcome> {
  const ref = getUserDocRef(uid);
  return settle(
    updateDoc(ref, {
      schoolTimeZone: zone ?? deleteField(),
      previousTimeZone: deleteField(),
      // Which day a reminder belongs to can change, so the cron looks again at its next run
      nextReminderAt: serverTimestamp(),
      updatedAt: new Date(),
    }),
    ref,
  );
}

export function finishOnboarding(uid: string, userData: OnboardingUserData): Promise<void> {
  return track(
    updateDoc(getUserDocRef(uid), {
      hasCompletedOnboarding: true,
      onboardingCompletedAt: new Date(),
      ...onboardingChoicesToWrite(userData),
      // The reminder cron looks at this user at its next run, with the settings chosen here
      nextReminderAt: serverTimestamp(),
    }),
  );
}

/**
 * Skips only if the server says so now. Kept on the device like other changes, a skip made offline
 * would end onboarding on reconnect for a student who has gone back to it. After `signal` aborts
 * nothing more is sent; a request already on its way can't be called back.
 */
export async function skipOnboarding(user: User, signal: AbortSignal): Promise<void> {
  const ref = getUserDocRef(user.uid);
  const skipped = {
    hasCompletedOnboarding: true,
    onboardingCompletedAt: new Date(),
    onboardingSkipped: true,
  };

  let isOver = false;
  const send = async () => {
    // Asked for here because the transaction would wait for a new token and then send, even after
    // the student has moved on
    await user.getIdToken();
    if (isOver || signal.aborted) return;
    // One attempt: the later ones would send it after the student was told it failed
    await runTransaction(
      db,
      async (transaction) => {
        transaction.update(ref, skipped);
      },
      { maxAttempts: 1 },
    );
  };

  try {
    await answerInTime(send());
  } finally {
    isOver = true;
  }
  if (signal.aborted) return;

  // A transaction doesn't change this device's copy, and the dashboard sends back an account whose
  // copy isn't finished. The server has these values, so it doesn't matter when this one arrives.
  track(updateDoc(ref, skipped)).catch((error) => {
    console.error("Could not show the skipped onboarding on this device:", error);
  });
}
