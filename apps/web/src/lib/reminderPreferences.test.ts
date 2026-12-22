import { describe, expect, it } from "vitest";
import { reminderPreferences } from "./reminderPreferences";

const base = {
  emailNotifications: true,
  hasConsentedToNotifications: true,
  notificationDaysBefore: 2,
  email: "student@example.test",
  notifySubmittedAssessments: true,
};

describe("reminderPreferences", () => {
  it("returns the settings for a valid user doc", () => {
    expect(reminderPreferences(base)).toEqual({
      email: "student@example.test",
      daysBefore: 2,
      notifySubmitted: true,
    });
  });

  it.each([
    ["emailNotifications is false", { emailNotifications: false }],
    ["emailNotifications is missing", { emailNotifications: undefined }],
    ["emailNotifications is a string", { emailNotifications: "true" }],
    ["emailNotifications is a number", { emailNotifications: 1 }],
    ["hasConsentedToNotifications is false", { hasConsentedToNotifications: false }],
    ["hasConsentedToNotifications is missing", { hasConsentedToNotifications: undefined }],
    ["hasConsentedToNotifications is a string", { hasConsentedToNotifications: "true" }],
    ["hasConsentedToNotifications is a number", { hasConsentedToNotifications: 1 }],
    ["notificationDaysBefore is missing", { notificationDaysBefore: undefined }],
    ["notificationDaysBefore is a string", { notificationDaysBefore: "3" }],
    ["notificationDaysBefore is 0", { notificationDaysBefore: 0 }],
    ["notificationDaysBefore is 0.5", { notificationDaysBefore: 0.5 }],
    ["notificationDaysBefore is negative", { notificationDaysBefore: -1 }],
    ["notificationDaysBefore is 31", { notificationDaysBefore: 31 }],
    ["email is missing", { email: undefined }],
    ["email is null", { email: null }],
    ["email is empty", { email: "" }],
    ["email is spaces", { email: "   " }],
    ["email is not an address", { email: "not-an-email" }],
    ["email has outer spaces", { email: " a@b.co " }],
  ])("returns null when %s", (_label, overrides) => {
    expect(reminderPreferences({ ...base, ...overrides })).toBeNull();
  });

  it.each([
    ["notificationDaysBefore is 1", { notificationDaysBefore: 1 }, { daysBefore: 1 }],
    ["notificationDaysBefore is 30", { notificationDaysBefore: 30 }, { daysBefore: 30 }],
    ["notificationDaysBefore is 2.5", { notificationDaysBefore: 2.5 }, { daysBefore: 2.5 }],
    ["notificationDaysBefore is NaN", { notificationDaysBefore: Number.NaN }, { daysBefore: 1 }],
    ["email is a truthy non-string", { email: 5 }, { email: "5" }],
    [
      "notifySubmittedAssessments is missing",
      { notifySubmittedAssessments: undefined },
      { notifySubmitted: true },
    ],
    [
      "notifySubmittedAssessments is null",
      { notifySubmittedAssessments: null },
      { notifySubmitted: true },
    ],
    [
      "notifySubmittedAssessments is a string",
      { notifySubmittedAssessments: "false" },
      { notifySubmitted: true },
    ],
    [
      "notifySubmittedAssessments is false",
      { notifySubmittedAssessments: false },
      { notifySubmitted: false },
    ],
  ])("keeps the expected value when %s", (_label, overrides, expected) => {
    expect(reminderPreferences({ ...base, ...overrides })).toMatchObject(expected);
  });
});
