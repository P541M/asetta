import { describe, expect, it } from "vitest";
import { timestamp } from "@/test/firestore";
import {
  canUseCachedUserDoc,
  DEFAULT_DISPLAY_PREFERENCES,
  displayPreferencesFromUserDoc,
  isSameUserDocUpdate,
  lastLoginToWrite,
  notificationSettingsFromUserDoc,
  onboardingChoicesFromUserDoc,
  onboardingChoicesToWrite,
  onboardingStatusFromUserDoc,
  pathAfterAuth,
  previousTimeZoneFromUserDoc,
  previousTimeZoneToWrite,
  profileFromUserDoc,
  schoolTimeZoneFromUserDoc,
  shouldRedirectToOnboarding,
  timeZoneToWrite,
  userDocErrorKind,
  userDocValues,
  verifiedEmailFromUserDoc,
} from "./userDoc";

describe("onboardingStatusFromUserDoc", () => {
  it("treats a missing doc as a new user who needs onboarding", () => {
    expect(onboardingStatusFromUserDoc(undefined)).toEqual({
      hasCompletedOnboarding: false,
      onboardingCompletedAt: undefined,
      isNewUser: true,
      needsOnboarding: true,
    });
  });

  it("reads a finished onboarding", () => {
    const completedAt = new Date(2026, 8, 1, 12, 5);
    expect(
      onboardingStatusFromUserDoc({
        hasCompletedOnboarding: true,
        onboardingCompletedAt: timestamp(completedAt),
      }),
    ).toEqual({
      hasCompletedOnboarding: true,
      onboardingCompletedAt: completedAt,
      isNewUser: false,
      needsOnboarding: false,
    });
  });

  it("needs onboarding when the doc has no onboarding fields", () => {
    expect(onboardingStatusFromUserDoc({ displayName: "Sam" })).toMatchObject({
      isNewUser: true,
      needsOnboarding: true,
    });
  });

  it("is not a new user once onboarding has a date, even if not completed", () => {
    expect(
      onboardingStatusFromUserDoc({
        hasCompletedOnboarding: false,
        onboardingCompletedAt: timestamp(new Date(2026, 8, 1)),
      }),
    ).toMatchObject({ isNewUser: false, needsOnboarding: true });
  });
});

describe("shouldRedirectToOnboarding", () => {
  it("never redirects without a status", () => {
    expect(shouldRedirectToOnboarding(null)).toBe(false);
  });

  it("follows needsOnboarding", () => {
    const status = onboardingStatusFromUserDoc(undefined);
    expect(shouldRedirectToOnboarding(status)).toBe(true);
    expect(shouldRedirectToOnboarding({ ...status, needsOnboarding: false })).toBe(false);
  });
});

describe("pathAfterAuth", () => {
  it("returns the requested app path for a finished account", () => {
    expect(
      pathAfterAuth(
        onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }),
        "/settings#reminders",
      ),
    ).toBe("/settings#reminders");
  });

  it("falls back to the dashboard without a requested path", () => {
    expect(pathAfterAuth(onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }))).toBe(
      "/dashboard",
    );
  });

  it.each([
    "https://example.com/settings",
    "//example.com/x",
    "/\\example.com/x",
    "/\t/example.com/x",
    "/\n/example.com/x",
    "javascript:alert(1)",
    "//",
    "settings",
    "",
  ])("rejects %j, which isn't a path inside the app", (path) => {
    expect(pathAfterAuth(onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }), path)).toBe(
      "/dashboard",
    );
  });

  it("keeps the query of a requested path", () => {
    const path = "/dashboard/fall/courses?course=CIS%25203760";
    expect(pathAfterAuth(onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }), path)).toBe(
      path,
    );
  });

  it("sends an account that hasn't finished onboarding to onboarding", () => {
    expect(pathAfterAuth(onboardingStatusFromUserDoc(undefined))).toBe("/onboarding");
    expect(pathAfterAuth(onboardingStatusFromUserDoc(undefined), "/onboarding")).toBe(
      "/onboarding",
    );
    expect(
      pathAfterAuth(onboardingStatusFromUserDoc({ institution: "" }), "/settings#reminders"),
    ).toBe("/onboarding");
  });

  it("sends an account that finished onboarding to the dashboard", () => {
    expect(pathAfterAuth(onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }))).toBe(
      "/dashboard",
    );
  });

  it.each(["/onboarding", "/onboarding?from=bookmark"])(
    "sends a finished account that asked for %j to the dashboard",
    (path) => {
      expect(
        pathAfterAuth(onboardingStatusFromUserDoc({ hasCompletedOnboarding: true }), path),
      ).toBe("/dashboard");
    },
  );

  it("sends a user doc that couldn't be read to the dashboard, never to onboarding", () => {
    expect(pathAfterAuth(null)).toBe("/dashboard");
    expect(pathAfterAuth(null, "/onboarding")).toBe("/dashboard");
  });
});

describe("displayPreferencesFromUserDoc", () => {
  it("uses the defaults without a doc or without the fields", () => {
    expect(displayPreferencesFromUserDoc(undefined)).toEqual(DEFAULT_DISPLAY_PREFERENCES);
    expect(displayPreferencesFromUserDoc({})).toEqual(DEFAULT_DISPLAY_PREFERENCES);
  });

  it("keeps each stored choice", () => {
    expect(
      displayPreferencesFromUserDoc({
        showDaysTillDue: false,
        showWeight: false,
        showNotes: false,
      }),
    ).toEqual({ showDaysTillDue: false, showWeight: false, showNotes: false });
  });

  it("ignores the statistics choice older docs still carry", () => {
    expect(displayPreferencesFromUserDoc({ showStatsBar: true })).toEqual({
      showDaysTillDue: true,
      showWeight: true,
      showNotes: true,
    });
  });
});

describe("profileFromUserDoc", () => {
  it("reads the display name and the institution", () => {
    expect(profileFromUserDoc({ displayName: "Sam", institution: "University of Guelph" })).toEqual(
      { displayName: "Sam", institution: "University of Guelph" },
    );
  });

  it("is empty without a doc or without the fields", () => {
    const empty = { displayName: "", institution: "" };
    expect(profileFromUserDoc(undefined)).toEqual(empty);
    expect(profileFromUserDoc({})).toEqual(empty);
    expect(profileFromUserDoc({ displayName: null, institution: null })).toEqual(empty);
  });
});

describe("notificationSettingsFromUserDoc", () => {
  it("reads what the user doc holds, and nothing else", () => {
    expect(
      notificationSettingsFromUserDoc({
        displayName: "Sam",
        emailNotifications: true,
        notificationDaysBefore: 7,
        email: "sam@example.test",
        notifySubmittedAssessments: false,
        hasConsentedToNotifications: true,
      }),
    ).toEqual({
      emailNotifications: true,
      notificationDaysBefore: 7,
      email: "sam@example.test",
      notifySubmittedAssessments: false,
    });
  });

  it("uses the defaults without a doc or without the fields", () => {
    const defaults = {
      emailNotifications: false,
      notificationDaysBefore: 1,
      email: "",
      notifySubmittedAssessments: true,
    };
    expect(notificationSettingsFromUserDoc(undefined)).toEqual(defaults);
    expect(notificationSettingsFromUserDoc({ displayName: "Sam" })).toEqual(defaults);
  });

  it("keeps a stored false and a stored 0, and reads a null address as empty", () => {
    expect(
      notificationSettingsFromUserDoc({
        emailNotifications: false,
        notificationDaysBefore: 0,
        email: null,
        notifySubmittedAssessments: false,
      }),
    ).toEqual({
      emailNotifications: false,
      notificationDaysBefore: 0,
      email: "",
      notifySubmittedAssessments: false,
    });
  });

  // The reminder run sends nothing without both, so the switch must not say otherwise
  it.each([
    { emailNotifications: true, hasConsentedToNotifications: true, on: true },
    { emailNotifications: true, hasConsentedToNotifications: false, on: false },
    { emailNotifications: true, hasConsentedToNotifications: undefined, on: false },
    { emailNotifications: false, hasConsentedToNotifications: true, on: false },
  ])(
    "reads on $emailNotifications and agreed $hasConsentedToNotifications as $on",
    ({ on, ...stored }) => {
      expect(notificationSettingsFromUserDoc(stored).emailNotifications).toBe(on);
    },
  );
});

describe("lastLoginToWrite", () => {
  const now = new Date(2026, 9, 11, 20, 30);

  it("records the first sign-in", () => {
    expect(lastLoginToWrite(undefined, now)).toBe(now);
  });

  it("records a sign-in on a later local day", () => {
    expect(lastLoginToWrite(timestamp(new Date(2026, 9, 10, 20, 30)), now)).toBe(now);
  });

  it("records a sign-in just after local midnight", () => {
    const last = timestamp(new Date(2026, 9, 10, 23, 59));
    expect(lastLoginToWrite(last, new Date(2026, 9, 11, 0, 1))).toEqual(
      new Date(2026, 9, 11, 0, 1),
    );
  });

  it.each([["yesterday"], [42], [null], [timestamp(new Date(Number.NaN))]])(
    "records a sign-in over an unreadable lastLogin (%j)",
    (stored) => {
      expect(lastLoginToWrite(stored, now)).toBe(now);
    },
  );

  it("writes nothing for a second sign-in the same local day", () => {
    expect(lastLoginToWrite(timestamp(new Date(2026, 9, 11, 0, 5)), now)).toBeNull();
  });

  it("reads a stored Date as well as a Timestamp", () => {
    expect(lastLoginToWrite(new Date(2026, 9, 11, 8, 0), now)).toBeNull();
  });

  it("counts the March DST day as one day", () => {
    const last = timestamp(new Date(2026, 2, 8, 0, 30));
    expect(lastLoginToWrite(last, new Date(2026, 2, 8, 23, 30))).toBeNull();
  });

  it("counts the November DST day as one day", () => {
    const last = timestamp(new Date(2026, 10, 1, 0, 30));
    expect(lastLoginToWrite(last, new Date(2026, 10, 1, 23, 30))).toBeNull();
  });
});

describe("userDocErrorKind", () => {
  it("reads Firestore's unavailable code as offline", () => {
    expect(userDocErrorKind({ code: "unavailable", message: "client is offline" })).toBe("offline");
  });

  it("reads an ID token that can't be renewed without a connection as offline", () => {
    expect(userDocErrorKind({ code: "auth/network-request-failed" })).toBe("offline");
  });

  it.each([[{ code: "permission-denied" }], [new Error("boom")], ["text"], [null]])(
    "reads anything else as a failure (%j)",
    (error) => {
      expect(userDocErrorKind(error)).toBe("failed");
    },
  );
});

describe("canUseCachedUserDoc", () => {
  it("is false for a missing doc and an unfinished one, true for a finished one", () => {
    expect(canUseCachedUserDoc(undefined)).toBe(false);
    expect(canUseCachedUserDoc({})).toBe(false);
    expect(canUseCachedUserDoc({ hasCompletedOnboarding: false })).toBe(false);
    expect(canUseCachedUserDoc({ hasCompletedOnboarding: true })).toBe(true);
  });
});

describe("timeZoneToWrite", () => {
  it("saves the browser's zone when none is stored", () => {
    expect(timeZoneToWrite(undefined, "America/Toronto")).toBe("America/Toronto");
  });

  it("saves the browser's zone when it has changed", () => {
    expect(timeZoneToWrite("Pacific/Auckland", "America/Toronto")).toBe("America/Toronto");
  });

  it("writes nothing when the zone is unchanged", () => {
    expect(timeZoneToWrite("America/Toronto", "America/Toronto")).toBeNull();
  });

  it("writes nothing when the browser has no usable zone", () => {
    expect(timeZoneToWrite("America/Toronto", null)).toBeNull();
    expect(timeZoneToWrite(undefined, null)).toBeNull();
  });

  it("replaces a stored value that isn't a zone name", () => {
    expect(timeZoneToWrite(42, "Asia/Kolkata")).toBe("Asia/Kolkata");
  });
});

describe("schoolTimeZoneFromUserDoc and previousTimeZoneFromUserDoc", () => {
  it.each([
    ["schoolTimeZone", schoolTimeZoneFromUserDoc],
    ["previousTimeZone", previousTimeZoneFromUserDoc],
  ])("reads %s only when it is a real zone", (field, read) => {
    expect(read({ [field]: "America/Toronto" })).toBe("America/Toronto");
    expect(read({ [field]: "Mars/Base" })).toBeNull();
    expect(read({ [field]: 42 })).toBeNull();
    expect(read({})).toBeNull();
    expect(read(undefined)).toBeNull();
  });
});

describe("previousTimeZoneToWrite", () => {
  const now = new Date(2026, 9, 15);
  const stored = { timeZone: "America/Toronto" };

  it("keeps the zone the device is leaving", () => {
    expect(previousTimeZoneToWrite(stored, "America/Vancouver", now)).toBe("America/Toronto");
  });

  it.each([
    ["a school zone is set", { ...stored, schoolTimeZone: "America/Toronto" }, "Asia/Tokyo"],
    [
      "an earlier zone is already kept",
      { timeZone: "America/Vancouver", previousTimeZone: "America/Toronto" },
      "Asia/Tokyo",
    ],
    ["no zone was stored", {}, "Asia/Tokyo"],
    ["the stored zone isn't one", { timeZone: "Mars/Base" }, "Asia/Tokyo"],
    ["the clocks agree", stored, "America/New_York"],
  ])("is null when %s", (_case, data, zone) => {
    expect(previousTimeZoneToWrite(data, zone, now)).toBeNull();
  });
});

describe("verifiedEmailFromUserDoc", () => {
  it("reads the address the server confirmed", () => {
    expect(verifiedEmailFromUserDoc({ verifiedEmail: "sam.lee@uni.example.test" })).toBe(
      "sam.lee@uni.example.test",
    );
  });

  it("is null without one, or for a doc that doesn't exist", () => {
    expect(verifiedEmailFromUserDoc({ email: "sam@example.test" })).toBeNull();
    expect(verifiedEmailFromUserDoc({ verifiedEmail: true })).toBeNull();
    expect(verifiedEmailFromUserDoc(undefined)).toBeNull();
  });
});

describe("onboardingChoicesFromUserDoc", () => {
  it("starts from the choices the user doc holds", () => {
    expect(
      onboardingChoicesFromUserDoc({
        displayName: "Sam",
        institution: "University of Guelph",
        hasConsentedToNotifications: true,
        emailNotifications: true,
        notificationDaysBefore: 14,
        email: "sam@example.test",
      }),
    ).toEqual({
      hasConsentedToNotifications: true,
      emailNotifications: true,
      notificationDaysBefore: 14,
      email: "sam@example.test",
    });
  });

  it("keeps notifications switched off", () => {
    expect(
      onboardingChoicesFromUserDoc({
        emailNotifications: false,
        hasConsentedToNotifications: false,
      }),
    ).toMatchObject({ emailNotifications: false, hasConsentedToNotifications: false });
  });

  it("uses the defaults, notifications off, without a doc or without the fields", () => {
    const defaults = {
      hasConsentedToNotifications: false,
      emailNotifications: false,
      notificationDaysBefore: 1,
      email: "",
    };
    expect(onboardingChoicesFromUserDoc(undefined)).toEqual(defaults);
    expect(onboardingChoicesFromUserDoc({ displayName: "Sam" })).toEqual(defaults);
  });

  it("starts with reminders off when the student never agreed to them", () => {
    expect(
      onboardingChoicesFromUserDoc({
        emailNotifications: true,
        hasConsentedToNotifications: false,
      }),
    ).toMatchObject({ emailNotifications: false, hasConsentedToNotifications: false });
  });

  it("writes back as it was read when the student changes nothing", () => {
    const off = { emailNotifications: false, hasConsentedToNotifications: false };
    expect(onboardingChoicesToWrite(onboardingChoicesFromUserDoc(off))).toMatchObject(off);
  });
});

describe("onboardingChoicesToWrite", () => {
  it("writes what the student chose", () => {
    const choices = {
      hasConsentedToNotifications: true,
      emailNotifications: true,
      notificationDaysBefore: 14,
      email: "sam@example.test",
    };
    expect(onboardingChoicesToWrite(choices)).toEqual(choices);
  });

  it("writes email notifications off when the student switched them off", () => {
    expect(
      onboardingChoicesToWrite({
        hasConsentedToNotifications: false,
        emailNotifications: false,
        notificationDaysBefore: 3,
        email: "sam@example.test",
      }),
    ).toMatchObject({ hasConsentedToNotifications: false, emailNotifications: false });
  });

  it("writes the defaults, notifications off, for choices never made", () => {
    expect(onboardingChoicesToWrite({})).toEqual({
      hasConsentedToNotifications: false,
      emailNotifications: false,
      notificationDaysBefore: 1,
      email: "",
    });
  });
});

describe("userDocValues", () => {
  it("gives the same defaults as the individual readers for a missing doc", () => {
    expect(userDocValues(undefined)).toEqual({
      onboardingStatus: onboardingStatusFromUserDoc(undefined),
      profile: profileFromUserDoc(undefined),
      displayPreferences: displayPreferencesFromUserDoc(undefined),
      notificationSettings: notificationSettingsFromUserDoc(undefined),
      onboardingChoices: onboardingChoicesFromUserDoc(undefined),
      verifiedEmail: verifiedEmailFromUserDoc(undefined),
      schoolTimeZone: null,
      previousTimeZone: null,
    });
  });
});

describe("isSameUserDocUpdate", () => {
  const completedAt = new Date(2026, 8, 1, 12, 5);
  const fullDoc = () => ({
    displayName: "Sam",
    institution: "University of Guelph",
    email: "sam@example.test",
    verifiedEmail: "sam@example.test",
    emailNotifications: true,
    hasConsentedToNotifications: true,
    notificationDaysBefore: 3,
    notifySubmittedAssessments: true,
    showDaysTillDue: true,
    showWeight: true,
    showNotes: true,
    hasCompletedOnboarding: true,
    onboardingCompletedAt: timestamp(completedAt),
  });

  it("treats equal data in separate objects as the same, including separate timestamps", () => {
    expect(
      isSameUserDocUpdate({ data: fullDoc(), error: null }, { data: fullDoc(), error: null }),
    ).toBe(true);
  });

  it("ignores a pending serverTimestamp confirming on nextReminderAt", () => {
    const pending = { ...fullDoc(), nextReminderAt: null };
    const confirmed = { ...fullDoc(), nextReminderAt: timestamp(new Date(2026, 8, 2, 9, 30)) };
    expect(
      isSameUserDocUpdate({ data: pending, error: null }, { data: confirmed, error: null }),
    ).toBe(true);
  });

  it("ignores changes to fields the app does not read", () => {
    const first = {
      ...fullDoc(),
      lastLogin: timestamp(new Date(2026, 8, 1, 8, 0)),
      updatedAt: timestamp(new Date(2026, 8, 1, 8, 0)),
      timeZone: "America/Toronto",
    };
    const second = {
      ...fullDoc(),
      lastLogin: timestamp(new Date(2026, 8, 2, 8, 0)),
      updatedAt: timestamp(new Date(2026, 8, 2, 9, 0)),
      timeZone: "Asia/Kolkata",
    };
    expect(isSameUserDocUpdate({ data: first, error: null }, { data: second, error: null })).toBe(
      true,
    );
  });

  it("treats repeated offline reports with no data as the same", () => {
    expect(
      isSameUserDocUpdate(
        { data: undefined, error: "offline" },
        { data: undefined, error: "offline" },
      ),
    ).toBe(true);
  });

  it("treats an absent field and its stored default as the same", () => {
    const withoutShowWeight = { ...fullDoc() };
    delete (withoutShowWeight as Record<string, unknown>).showWeight;
    expect(
      isSameUserDocUpdate(
        { data: withoutShowWeight, error: null },
        { data: fullDoc(), error: null },
      ),
    ).toBe(true);
  });

  it.each([
    ["displayName", { displayName: "Alex" }],
    ["institution", { institution: "University of Waterloo" }],
    ["email", { email: "alex@example.test" }],
    ["verifiedEmail", { verifiedEmail: "alex@example.test" }],
    ["emailNotifications", { emailNotifications: false }],
    ["hasConsentedToNotifications", { hasConsentedToNotifications: false }],
    ["notificationDaysBefore", { notificationDaysBefore: 7 }],
    ["notifySubmittedAssessments", { notifySubmittedAssessments: false }],
    ["showDaysTillDue", { showDaysTillDue: false }],
    ["showWeight", { showWeight: false }],
    ["showNotes", { showNotes: false }],
    ["schoolTimeZone", { schoolTimeZone: "America/Toronto" }],
    ["previousTimeZone", { previousTimeZone: "America/Toronto" }],
    ["hasCompletedOnboarding", { hasCompletedOnboarding: false }],
    ["onboardingCompletedAt", { onboardingCompletedAt: timestamp(new Date(2026, 8, 2, 12, 5)) }],
  ])("detects a change in %s", (_field, change) => {
    expect(
      isSameUserDocUpdate(
        { data: fullDoc(), error: null },
        { data: { ...fullDoc(), ...change }, error: null },
      ),
    ).toBe(false);
  });

  it("distinguishes offline with no data from a missing doc confirmed by the server", () => {
    expect(
      isSameUserDocUpdate({ data: undefined, error: "offline" }, { data: undefined, error: null }),
    ).toBe(false);
  });

  it("distinguishes loaded data from an error, and offline from failed", () => {
    expect(
      isSameUserDocUpdate({ data: fullDoc(), error: null }, { data: undefined, error: "failed" }),
    ).toBe(false);
    expect(
      isSameUserDocUpdate(
        { data: undefined, error: "offline" },
        { data: undefined, error: "failed" },
      ),
    ).toBe(false);
  });

  it("distinguishes a missing doc from a newly created one", () => {
    expect(
      isSameUserDocUpdate(
        { data: undefined, error: null },
        { data: { displayName: "Sam", email: "sam@example.test" }, error: null },
      ),
    ).toBe(false);
  });

  it("detects a refused save reverting from the pending value to the old value", () => {
    const pending = { ...fullDoc(), showWeight: false };
    const reverted = { ...fullDoc(), showWeight: true };
    expect(
      isSameUserDocUpdate({ data: pending, error: null }, { data: reverted, error: null }),
    ).toBe(false);
  });
});
