import { describe, expect, it } from "vitest";
import { fakeCalendarFirestore } from "@/test/calendarFirestore";
import { deleteAccountData } from "./accountDeletion";
import { calendarFile, MAX_FILE_BYTES, REUSE_MS } from "./calendarFeed";
import {
  calendarLinkPath,
  newCalendarToken,
  removeCalendarLink,
  replaceCalendarToken,
} from "./calendarLink";

const NOW = new Date(Date.UTC(2026, 9, 15, 12, 0, 0));

describe("calendarFile", () => {
  it("combines assessments from every semester and settles best-of per semester", async () => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "America/Toronto" },
      [calendarLinkPath("u1")]: { token },
      "users/u1/semesters/fall": { name: "Fall 2026" },
      "users/u1/semesters/winter": { name: "Winter 2027" },
      "users/u1/semesters/fall/assessments/a1": {
        courseName: "CIS 3760",
        assignmentName: "Quiz 1",
        dueDate: "2026-10-15",
        dueTime: "23:59",
        weight: 5,
        bestOf: { group: "quizzes", count: 1 },
        status: "Submitted",
        mark: 95,
        notes: "Private note",
      },
      "users/u1/semesters/fall/assessments/a2": {
        courseName: "CIS 3760",
        assignmentName: "Quiz 2",
        dueDate: "2026-10-22",
        dueTime: "23:59",
        weight: 5,
        bestOf: { group: "quizzes", count: 1 },
      },
      "users/u1/semesters/winter/assessments/b1": {
        courseName: "CIS 3760",
        assignmentName: "Quiz 1",
        dueDate: "2027-02-01",
        dueTime: "14:00",
        weight: 10,
        bestOf: { group: "quizzes", count: 1 },
      },
      "users/u1/semesters/winter/assessments/b2": {
        courseName: "MATH 1200",
        assignmentName: "Unconfirmed",
        dueDate: "2027-02-05",
        dueTime: "12:00",
        weight: 10,
        needsReview: true,
      },
    });

    const ics = await calendarFile(fake.db, token, NOW);
    expect(ics).not.toBeNull();
    expect(ics).toContain("UID:a1@asetta.app");
    expect(ics).toContain("UID:a2@asetta.app");
    expect(ics).toContain("UID:b1@asetta.app");
    expect(ics).not.toContain("UID:b2@asetta.app");
    // Fall has 2 quizzes (best 1 of 2); Winter has 1 quiz (best 1)
    expect(ics).toContain("DESCRIPTION:Weight: 5% (best 1 of 2)");
    expect(ics).toContain("DESCRIPTION:Weight: 10% (best 1)");
    expect(ics).not.toContain("Private note");
    expect(ics).not.toContain("Submitted");
    expect(ics).not.toContain("95");

    // Selected fields never include mark, notes or status
    const assessmentSelects = fake.selectCalls.filter((c) => c.collection === "assessments");
    expect(assessmentSelects.length).toBe(2);
    for (const call of assessmentSelects) {
      expect(call.fields).not.toContain("mark");
      expect(call.fields).not.toContain("notes");
      expect(call.fields).not.toContain("status");
    }
  });

  it("uses the user's saved time zone and falls back to Toronto when missing or invalid", async () => {
    const tAuckland = newCalendarToken();
    const tMissing = newCalendarToken();
    const tInvalid = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "Pacific/Auckland" },
      [calendarLinkPath("u1")]: { token: tAuckland },
      "users/u1/semesters/s1": { name: "Term" },
      "users/u1/semesters/s1/assessments/a1": {
        courseName: "CS",
        assignmentName: "Lab",
        dueDate: "2026-10-15",
        dueTime: "09:00",
        weight: 10,
      },
      "users/u2": {},
      [calendarLinkPath("u2")]: { token: tMissing },
      "users/u2/semesters/s1": { name: "Term" },
      "users/u2/semesters/s1/assessments/a2": {
        courseName: "CS",
        assignmentName: "Lab",
        dueDate: "2026-10-15",
        dueTime: "09:00",
        weight: 10,
      },
      "users/u3": { timeZone: "Not/A_Zone" },
      [calendarLinkPath("u3")]: { token: tInvalid },
      "users/u3/semesters/s1": { name: "Term" },
      "users/u3/semesters/s1/assessments/a3": {
        courseName: "CS",
        assignmentName: "Lab",
        dueDate: "2026-10-15",
        dueTime: "09:00",
        weight: 10,
      },
    });

    // Auckland Oct 15 09:00 NZDT = Oct 14 20:00 UTC (starts 5 minutes earlier)
    const auckland = await calendarFile(fake.db, tAuckland, NOW);
    expect(auckland).toContain("DTSTART:20261014T195500Z");
    expect(auckland).toContain("DTEND:20261014T200000Z");
    // Toronto Oct 15 09:00 EDT = Oct 15 13:00 UTC (starts 5 minutes earlier)
    const missing = await calendarFile(fake.db, tMissing, NOW);
    expect(missing).toContain("DTSTART:20261015T125500Z");
    expect(missing).toContain("DTEND:20261015T130000Z");
    const invalid = await calendarFile(fake.db, tInvalid, NOW);
    expect(invalid).toContain("DTSTART:20261015T125500Z");
    expect(invalid).toContain("DTEND:20261015T130000Z");
  });

  it("reuses the stored file for 5h59m without reading user, semesters or assessments, then rebuilds at 6h", async () => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "UTC" },
      [calendarLinkPath("u1")]: { token },
      "users/u1/semesters/s1": { name: "Fall" },
      "users/u1/semesters/s1/assessments/a1": {
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        dueDate: "2026-10-15",
        dueTime: "14:00",
        weight: 30,
      },
    });

    const first = await calendarFile(fake.db, token, NOW);
    expect(first).toContain("UID:a1@asetta.app");
    expect(first).toContain("DTSTART:20261015T135500Z");
    expect(first).toContain("DTEND:20261015T140000Z");

    // Change the due date in Firestore
    fake.store.set("users/u1/semesters/s1/assessments/a1", {
      courseName: "CIS 3760",
      assignmentName: "Midterm",
      dueDate: "2026-10-20",
      dueTime: "16:00",
      weight: 30,
    });
    fake.resetReads();

    // At 5h59m: cached copy returned with no extra reads
    const at5h59m = new Date(NOW.getTime() + REUSE_MS - 60_000);
    const cached = await calendarFile(fake.db, token, at5h59m);
    expect(cached).toBe(first);
    expect(fake.reads.users).toBeUndefined();
    expect(fake.reads.semesters).toBeUndefined();
    expect(fake.reads.assessments).toBeUndefined();

    // At 6h exactly: rebuilds with the updated date and the same UID
    const at6h = new Date(NOW.getTime() + REUSE_MS);
    const rebuilt = await calendarFile(fake.db, token, at6h);
    expect(rebuilt).toContain("UID:a1@asetta.app");
    expect(rebuilt).toContain("DTSTART:20261020T155500Z");
    expect(rebuilt).toContain("DTEND:20261020T160000Z");
    expect(rebuilt).not.toContain("DTEND:20261015T140000Z");
  });

  it("returns null immediately after turning off, replacing, or deleting the account even with a fresh cached file", async () => {
    const buildFresh = async () => {
      const token = newCalendarToken();
      const fake = fakeCalendarFirestore({
        "users/u1": { timeZone: "UTC" },
        [calendarLinkPath("u1")]: { token },
        "users/u1/semesters/s1": { name: "Fall" },
        "users/u1/semesters/s1/assessments/a1": {
          courseName: "CS",
          assignmentName: "Lab",
          dueDate: "2026-10-15",
          dueTime: "12:00",
          weight: 10,
        },
      });
      const ics = await calendarFile(fake.db, token, NOW);
      expect(ics).not.toBeNull();
      return { fake, token };
    };

    const soon = new Date(NOW.getTime() + 60_000);

    // Turned off
    const off = await buildFresh();
    await removeCalendarLink(off.fake.db, "u1");
    expect(await calendarFile(off.fake.db, off.token, soon)).toBeNull();

    // Replaced
    const replaced = await buildFresh();
    await replaceCalendarToken(replaced.fake.db, "u1");
    expect(await calendarFile(replaced.fake.db, replaced.token, soon)).toBeNull();

    // Account deleted through the real deleteAccountData
    const deleted = await buildFresh();
    await deleteAccountData(deleted.fake.db, "u1");
    expect(await calendarFile(deleted.fake.db, deleted.token, soon)).toBeNull();
    expect(deleted.fake.store.has(calendarLinkPath("u1"))).toBe(false);
  });

  it("writes nothing back and returns null if turned off, replaced, or deleted during a build", async () => {
    const setup = () => {
      const token = newCalendarToken();
      const fake = fakeCalendarFirestore({
        "users/u1": { timeZone: "UTC" },
        [calendarLinkPath("u1")]: { token },
        "users/u1/semesters/s1": { name: "Fall" },
        "users/u1/semesters/s1/assessments/a1": {
          courseName: "CS",
          assignmentName: "Lab",
          dueDate: "2026-10-15",
          dueTime: "12:00",
          weight: 10,
        },
      });
      return { fake, token };
    };

    // Turned off during build
    const off = setup();
    off.fake.onBeforeNextTransaction(() => removeCalendarLink(off.fake.db, "u1"));
    expect(await calendarFile(off.fake.db, off.token, NOW)).toBeNull();
    expect(off.fake.store.has(calendarLinkPath("u1"))).toBe(false);

    // Replaced during build
    const replaced = setup();
    let newToken: string | null = null;
    replaced.fake.onBeforeNextTransaction(async () => {
      newToken = await replaceCalendarToken(replaced.fake.db, "u1");
    });
    expect(await calendarFile(replaced.fake.db, replaced.token, NOW)).toBeNull();
    expect(replaced.fake.store.get(calendarLinkPath("u1"))).toEqual({ token: newToken });

    // Deleted during build
    const deleted = setup();
    deleted.fake.onBeforeNextTransaction(() => deleteAccountData(deleted.fake.db, "u1"));
    expect(await calendarFile(deleted.fake.db, deleted.token, NOW)).toBeNull();
    expect(deleted.fake.store.has(calendarLinkPath("u1"))).toBe(false);
  });

  it("caps an oversized calendar within MAX_FILE_BYTES before saving", async () => {
    const token = newCalendarToken();
    const initial: Record<string, Record<string, unknown>> = {
      "users/u1": { timeZone: "UTC" },
      [calendarLinkPath("u1")]: { token },
      "users/u1/semesters/s1": { name: "Big" },
    };
    // ~500 bytes per event -> 2,500 events exceed 1,000,000 bytes
    const longName = "Assessment ".repeat(25);
    for (let i = 0; i < 2500; i++) {
      const day = new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
      initial[`users/u1/semesters/s1/assessments/a${i}`] = {
        courseName: "CIS 3760",
        assignmentName: `${longName}${i}`,
        dueDate: day,
        dueTime: "23:59",
        weight: 1,
      };
    }

    const fake = fakeCalendarFirestore(initial);
    const ics = await calendarFile(fake.db, token, NOW);
    expect(ics).not.toBeNull();
    const bytes = new TextEncoder().encode(ics!).length;
    expect(bytes).toBeLessThanOrEqual(MAX_FILE_BYTES);
    expect(bytes).toBeGreaterThan(MAX_FILE_BYTES - 2000);
    // Latest event kept, earliest dropped
    expect(ics).toContain("UID:a2499@asetta.app");
    expect(ics).not.toContain("UID:a0@asetta.app");
    expect(fake.store.get(calendarLinkPath("u1"))?.file).toBe(ics);
  });
});

describe("calendarFile with a school zone", () => {
  const seed = (user: Record<string, unknown>) => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": user,
      [calendarLinkPath("u1")]: { token },
      "users/u1/semesters/s1": { name: "Fall" },
      "users/u1/semesters/s1/assessments/a1": {
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        dueDate: "2026-10-15",
        dueTime: "23:59",
        weight: 30,
      },
    });
    return { token, fake };
  };

  it("reads due times in the school's zone, not the device's", async () => {
    const { token, fake } = seed({
      timeZone: "America/Vancouver",
      schoolTimeZone: "America/Toronto",
    });
    expect(await calendarFile(fake.db, token, NOW)).toContain("DTEND:20261016T035900Z");
  });

  it("uses the device's zone when the school's isn't one", async () => {
    const { token, fake } = seed({ timeZone: "America/Vancouver", schoolTimeZone: "Mars/Base" });
    expect(await calendarFile(fake.db, token, NOW)).toContain("DTEND:20261016T065900Z");
  });

  it("reuses the file after a change until it is 6 hours old", async () => {
    const { token, fake } = seed({ timeZone: "America/Vancouver" });
    const first = await calendarFile(fake.db, token, NOW);

    fake.store.set("users/u1", {
      timeZone: "America/Vancouver",
      schoolTimeZone: "America/Toronto",
    });
    const before = new Date(NOW.getTime() + REUSE_MS - 60_000);
    expect(await calendarFile(fake.db, token, before)).toBe(first);
    const after = new Date(NOW.getTime() + REUSE_MS);
    expect(await calendarFile(fake.db, token, after)).toContain("DTEND:20261016T035900Z");
  });
});
