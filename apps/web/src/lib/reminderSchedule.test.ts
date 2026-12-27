import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import type { Assessment } from "@/types/assessment";
import { claimDecision } from "./reminderCron";
import {
  DEFAULT_TIME_ZONE,
  dueInstant,
  dueReminders,
  nextReminderRun,
  recordCoversDueDate,
  reminderDueDates,
  reminderRecordId,
  resolveTimeZone,
  type ReminderAssessment,
  type ReminderSettings,
} from "./reminderSchedule";

// These functions take the user's zone as a parameter, so "now" is an absolute instant built with
// Date.UTC: the same moment whichever zone the suite runs in. The comments give the local time.
const utc = (month: number, day: number, hours: number, minutes = 0, year = 2026) =>
  new Date(Date.UTC(year, month - 1, day, hours, minutes));

const assessment = (overrides: Partial<Assessment> = {}): ReminderAssessment => ({
  ...makeAssessment(overrides),
  id: overrides.id ?? "a1",
});

const run = (
  timeZone: string,
  now: Date,
  assessments: ReminderAssessment[],
  settings: Partial<ReminderSettings> = {},
  schoolTimeZone: string | null = null,
) =>
  dueReminders({
    assessments,
    settings: { daysBefore: 3, notifySubmitted: true, ...settings },
    timeZone,
    schoolTimeZone,
    now,
  });

const ids = (reminders: { assessmentId: string }[]) => reminders.map((r) => r.assessmentId);

describe("dueReminders", () => {
  describe("9:30 on the target day, in the user's zone", () => {
    it("sends N days before the due date, from 9:30 in Toronto", () => {
      // Oct 12, 09:35 EDT
      expect(run("America/Toronto", utc(10, 12, 13, 35), [assessment()])).toEqual([
        {
          assessmentId: "a1",
          targetDay: "2026-10-12",
          daysUntilDue: 3,
          dueDate: "2026-10-15",
          dueTime: "23:59",
        },
      ]);
    });

    it("sends nothing on the target day before 9:30", () => {
      // Oct 12, 09:25 EDT
      expect(run("America/Toronto", utc(10, 12, 13, 25), [assessment()])).toEqual([]);
    });

    it("sends nothing before the target day, even under N+1 days from the due moment", () => {
      // Oct 11, 10:00 EDT; due Oct 15 at 08:00, so the reminder belongs to Oct 12
      expect(run("America/Toronto", utc(10, 11, 14), [assessment({ dueTime: "08:00" })])).toEqual(
        [],
      );
    });

    it("uses the user's zone east of UTC (Auckland, UTC+13 in October)", () => {
      // Oct 12, 09:35 NZDT is Oct 11 in UTC
      expect(run("Pacific/Auckland", utc(10, 11, 20, 35), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 3 }),
      ]);
    });

    it("uses a half-hour zone (Kolkata, UTC+5:30), from 9:30 exactly", () => {
      // Oct 12, 09:30 IST
      expect(run("Asia/Kolkata", utc(10, 12, 4), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 3 }),
      ]);
    });

    it("sends nothing in Kolkata at 09:29", () => {
      expect(run("Asia/Kolkata", utc(10, 12, 3, 59), [assessment({ dueTime: "20:00" })])).toEqual(
        [],
      );
    });

    it("uses UTC as a zone", () => {
      // Oct 12, 09:30 UTC; due Oct 15 at 09:00 UTC
      expect(run("UTC", utc(10, 12, 9, 30), [assessment({ dueTime: "09:00" })])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 3 }),
      ]);
    });
  });

  describe("day count", () => {
    it("counts calendar days, not 24-hour blocks: due at 08:00 three days out is 3", () => {
      // Oct 12, 09:35 EDT; due Oct 15 at 08:00 (under 71 hours away)
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ dueTime: "08:00" })]),
      ).toEqual([expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 3 })]);
    });

    it("never says 'due in 0 days' for an assessment due tomorrow", () => {
      // Oct 12, 17:00 EDT; due Oct 13 at 05:00, 12 hours away
      expect(
        run(
          "America/Toronto",
          utc(10, 12, 21),
          [assessment({ dueDate: "2026-10-13", dueTime: "05:00" })],
          {
            daysBefore: 1,
          },
        ),
      ).toEqual([expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 1 })]);
    });
  });

  describe("stored times", () => {
    it("accepts an unpadded time and pads it", () => {
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ dueTime: "9:00" })]),
      ).toEqual([expect.objectContaining({ targetDay: "2026-10-12", dueTime: "09:00" })]);
    });

    it("accepts a 12-hour time, as older uploads stored it", () => {
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ dueTime: "11:59 PM" })]),
      ).toEqual([expect.objectContaining({ dueTime: "23:59" })]);
    });

    it("reads a missing time as 23:59 in the user's zone, not as UTC midnight", () => {
      // Oct 14, 09:35 EDT; due Oct 15 with no time
      expect(
        run("America/Toronto", utc(10, 14, 13, 35), [assessment({ dueTime: "" })], {
          daysBefore: 1,
        }),
      ).toEqual([
        expect.objectContaining({ targetDay: "2026-10-14", daysUntilDue: 1, dueTime: "23:59" }),
      ]);
    });
  });

  describe("which assessments", () => {
    it("skips a Missed assessment", () => {
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ status: "Missed" })]),
      ).toEqual([]);
    });

    it("skips an assessment whose due date needs review", () => {
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ needsReview: true })]),
      ).toEqual([]);
    });

    it("skips a Submitted assessment when the user opted out, and keeps it otherwise", () => {
      const submitted = [assessment({ status: "Submitted" })];
      const now = utc(10, 12, 13, 35);
      expect(run("America/Toronto", now, submitted, { notifySubmitted: false })).toEqual([]);
      expect(ids(run("America/Toronto", now, submitted, { notifySubmitted: true }))).toEqual([
        "a1",
      ]);
    });

    it("skips an old Completed assessment when the user opted out of submitted reminders", () => {
      const legacy: ReminderAssessment[] = [
        { ...assessment(), status: "Completed" },
        { ...assessment({ id: "a2" }), status: "Under Review" },
      ];
      const now = utc(10, 12, 13, 35);
      expect(run("America/Toronto", now, legacy, { notifySubmitted: false })).toEqual([]);
      expect(ids(run("America/Toronto", now, legacy, { notifySubmitted: true }))).toEqual([
        "a1",
        "a2",
      ]);
    });

    it("skips an assessment that is already due", () => {
      // Oct 16, 09:35 EDT
      expect(run("America/Toronto", utc(10, 16, 13, 35), [assessment()])).toEqual([]);
    });

    it("skips an assessment whose reminder day is still ahead", () => {
      expect(
        run("America/Toronto", utc(10, 12, 13, 35), [assessment({ dueDate: "2026-10-20" })]),
      ).toEqual([]);
    });

    it.each([["2026-15-03"], ["Sept 30, 2026"], ["TBA"], [""]])(
      "skips a stored date that isn't YYYY-MM-DD: %j",
      (dueDate) => {
        expect(run("America/Toronto", utc(10, 12, 13, 35), [assessment({ dueDate })])).toEqual([]);
      },
    );
  });

  it("lists the soonest first", () => {
    // Oct 12, 09:35 EDT, with the reminder for Oct 14 still to catch up
    const reminders = run("America/Toronto", utc(10, 12, 13, 35), [
      assessment({ id: "evening", dueTime: "23:59" }),
      assessment({ id: "late", dueDate: "2026-10-14", dueTime: "12:00" }),
      assessment({ id: "morning", dueTime: "9:00" }),
    ]);
    expect(ids(reminders)).toEqual(["late", "morning", "evening"]);
  });

  describe("DST (2026)", () => {
    it("Mar 8, spring forward in Toronto: nothing at 09:29 EDT", () => {
      expect(
        run("America/Toronto", utc(3, 8, 13, 29), [assessment({ dueDate: "2026-03-11" })]),
      ).toEqual([]);
    });

    it("Mar 8, spring forward in Toronto: sends at 09:30 EDT", () => {
      expect(
        run("America/Toronto", utc(3, 8, 13, 30), [assessment({ dueDate: "2026-03-11" })]),
      ).toEqual([expect.objectContaining({ targetDay: "2026-03-08", daysUntilDue: 3 })]);
    });

    it("Nov 1, fall back in Toronto: nothing at 08:35 EST", () => {
      expect(
        run("America/Toronto", utc(11, 1, 13, 35), [assessment({ dueDate: "2026-11-04" })]),
      ).toEqual([]);
    });

    it("Nov 1, fall back in Toronto: sends at 09:35 EST", () => {
      expect(
        run("America/Toronto", utc(11, 1, 14, 35), [assessment({ dueDate: "2026-11-04" })]),
      ).toEqual([expect.objectContaining({ targetDay: "2026-11-01", daysUntilDue: 3 })]);
    });
  });

  describe("late runs", () => {
    it("a run later the same day still sends the day's reminder", () => {
      // Oct 12, 18:00 EDT: every slot since 09:30 was missed
      expect(run("America/Toronto", utc(10, 12, 22), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 3 }),
      ]);
    });

    it("a run the next morning catches up yesterday's reminder", () => {
      // Oct 13, 02:00 EDT
      expect(run("America/Toronto", utc(10, 13, 6), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 2 }),
      ]);
    });
  });

  describe("a failed send", () => {
    it("keeps its record ID the next day, after the day count has changed", () => {
      const first = run("America/Toronto", utc(10, 12, 13, 35), [assessment()]);
      const next = run("America/Toronto", utc(10, 13, 13, 35), [assessment()]);
      expect(next).toHaveLength(1);
      expect(next[0].daysUntilDue).toBe(2);
      expect(reminderRecordId("u1", next[0])).toBe(reminderRecordId("u1", first[0]));
    });

    it("goes out in the next run after the day count has changed", () => {
      // Run 1 (Oct 12, 09:35 EDT) claims the reminder, and the send fails.
      const firstRun = utc(10, 12, 13, 35);
      const [first] = run("America/Toronto", firstRun, [assessment()]);
      expect(claimDecision(undefined, firstRun)).toEqual({ claim: true, attempt: 1 });
      const failed = { status: "failed", attempts: 1, lastAttemptAt: firstRun };

      // The next run is the next day (only the daily backstop ran): "due in 2 days" now.
      const nextRun = utc(10, 13, 13, 35);
      const [next] = run("America/Toronto", nextRun, [assessment()]);
      expect(next).toMatchObject({ daysUntilDue: 2 });
      expect(reminderRecordId("u1", next)).toBe(reminderRecordId("u1", first));
      expect(claimDecision(failed, nextRun)).toEqual({ claim: true, attempt: 2 });
    });
  });

  describe("after the reminder day", () => {
    it("sends for work added after its reminder day, on every day until it is due", () => {
      // 7 days before, due Oct 16: noon Toronto on Oct 12 through Oct 16
      const work = [assessment({ dueDate: "2026-10-16" })];
      for (const day of [12, 13, 14, 15, 16]) {
        expect(run("America/Toronto", utc(10, day, 16), work, { daysBefore: 7 })).toEqual([
          expect.objectContaining({ targetDay: "2026-10-09", daysUntilDue: 16 - day }),
        ]);
      }
    });

    it("still sends on the due date before the due time, more than two days past the reminder day", () => {
      // Oct 15, 09:35 EDT: the Oct 12 reminder was never sent, and it is still before the due time
      expect(run("America/Toronto", utc(10, 15, 13, 35), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 0 }),
      ]);
    });

    it("still catches up a reminder from two days back", () => {
      // Oct 14, 09:35 EDT
      expect(run("America/Toronto", utc(10, 14, 13, 35), [assessment()])).toEqual([
        expect.objectContaining({ targetDay: "2026-10-12", daysUntilDue: 1 }),
      ]);
    });

    it("returns late work due today before its due time, and not after", () => {
      const work = [assessment({ dueDate: "2026-10-15", dueTime: "14:00" })];
      // Oct 15, 13:59 EDT and 14:00 EDT
      expect(run("America/Toronto", utc(10, 15, 17, 59), work, { daysBefore: 7 })).toEqual([
        expect.objectContaining({ targetDay: "2026-10-08", daysUntilDue: 0 }),
      ]);
      expect(run("America/Toronto", utc(10, 15, 18, 0), work, { daysBefore: 7 })).toEqual([]);
    });

    it("skips late work that is Missed, needs review, or Submitted when opted out", () => {
      // Oct 14, 12:00 EDT; due Oct 15 with 7 days before
      const now = utc(10, 14, 16);
      expect(
        run("America/Toronto", now, [assessment({ status: "Missed" })], { daysBefore: 7 }),
      ).toEqual([]);
      expect(
        run("America/Toronto", now, [assessment({ needsReview: true })], { daysBefore: 7 }),
      ).toEqual([]);
      expect(
        run("America/Toronto", now, [assessment({ status: "Submitted" })], {
          daysBefore: 7,
          notifySubmitted: false,
        }),
      ).toEqual([]);
    });
  });
});

describe("reminderDueDates", () => {
  it.each([
    // Oct 12, 09:35 EDT: today through 3 days on, so due Oct 12 to 15
    ["Toronto", "America/Toronto", utc(10, 12, 13, 35), 3, "2026-10-12", "2026-10-15"],
    // Oct 12, 09:35 NZDT, still Oct 11 in UTC
    ["Auckland", "Pacific/Auckland", utc(10, 11, 20, 35), 3, "2026-10-12", "2026-10-15"],
    // Oct 12, 00:05 IST, still Oct 11 in UTC
    [
      "Kolkata just after midnight",
      "Asia/Kolkata",
      utc(10, 11, 18, 35),
      3,
      "2026-10-12",
      "2026-10-15",
    ],
    // Oct 11, 23:30 EDT, already Oct 12 in UTC
    ["Toronto late evening", "America/Toronto", utc(10, 12, 3, 30), 3, "2026-10-11", "2026-10-14"],
    ["one day before", "UTC", utc(10, 12, 9, 35), 1, "2026-10-12", "2026-10-13"],
    [
      "30 days before, across a month end",
      "UTC",
      utc(10, 12, 9, 35),
      30,
      "2026-10-12",
      "2026-11-11",
    ],
    ["across a year end", "UTC", utc(12, 30, 9, 35), 7, "2026-12-30", "2027-01-06"],
  ])(
    "gives the due dates a reminder can come from: %s",
    (_case, zone, now, daysBefore, from, to) => {
      expect(reminderDueDates(zone, now, daysBefore)).toEqual({ from, to });
    },
  );

  it("holds every due date dueReminders can send, in any zone, across both DST weekends", () => {
    let sent = 0;
    const outside: string[] = [];
    const differences: string[] = [];
    const zones = [
      ["America/Toronto", null],
      ["Pacific/Auckland", null],
      ["Asia/Kolkata", null],
      ["UTC", null],
      ["America/Toronto", "America/Toronto"],
      ["Asia/Kolkata", "America/Toronto"],
      ["Pacific/Pago_Pago", "Pacific/Kiritimati"],
      ["Pacific/Kiritimati", "Pacific/Pago_Pago"],
    ] as const;
    for (const [zone, school] of zones) {
      for (const start of [utc(3, 6, 0), utc(10, 30, 0)]) {
        // Every 3 hours for 4 days
        for (let step = 0; step < 32; step++) {
          const now = new Date(start.getTime() + step * 3 * 60 * 60 * 1000);
          for (const daysBefore of [1, 2, 3, 7, 30]) {
            const { from, to } = reminderDueDates(zone, now, daysBefore, school);
            // Due dates within 3 days of either end: one between the ends is in the range whatever is
            // sent. At 23:59, which gets a reminder whenever an earlier time that day does
            const dueDates = new Set(
              [from, to].flatMap((end) =>
                [-3, -2, -1, 0, 1, 2, 3].map((days) => shiftDay(end, days)),
              ),
            );
            const assessments = [...dueDates].map((dueDate) =>
              assessment({ id: dueDate, dueDate, dueTime: "23:59" }),
            );
            const reminders = run(zone, now, assessments, { daysBefore }, school);
            for (const reminder of reminders) {
              sent++;
              if (reminder.dueDate < from || reminder.dueDate > to) {
                outside.push(`${reminder.dueDate} in ${zone} at ${now.toISOString()}`);
              }
            }
            if (school === zone) {
              const plain = run(zone, now, assessments, { daysBefore });
              if (JSON.stringify(reminders) !== JSON.stringify(plain)) {
                differences.push(`${zone} at ${now.toISOString()}`);
              }
            }
          }
        }
      }
    }
    expect(outside).toEqual([]);
    expect(differences).toEqual([]);
    expect(sent).toBeGreaterThan(1000); // the check above really ran
  }, 30_000);

  it("holds nothing extra: after 9:30 every date in it has a reminder", () => {
    // Oct 12, 09:35 EDT
    const now = utc(10, 12, 13, 35);
    for (const daysBefore of [1, 2, 3, 7, 30]) {
      const { from, to } = reminderDueDates("America/Toronto", now, daysBefore);
      const inRange: ReminderAssessment[] = [];
      for (let day = from; day <= to; day = shiftDay(day, 1)) {
        inRange.push(assessment({ id: day, dueDate: day }));
      }
      expect(inRange).toHaveLength(daysBefore + 1);
      expect(ids(run("America/Toronto", now, inRange, { daysBefore }))).toEqual(
        inRange.map((a) => a.id),
      );
    }
  });
});

describe("recordCoversDueDate", () => {
  it("matches an equal dueDate and rejects a different one", () => {
    expect(recordCoversDueDate({ dueDate: "2026-10-15" }, "2026-10-15")).toBe(true);
    expect(recordCoversDueDate({ dueDate: "2026-10-15" }, "2026-10-16")).toBe(false);
  });

  it.each([
    ["offset 0", "2026-10-15", true],
    ["offset 1", "2026-10-16", true],
    ["offset 2", "2026-10-17", true],
    ["offset -1", "2026-10-14", false],
    ["offset 3", "2026-10-18", false],
  ])("handles an undated record at %s", (_label, dueDate, expected) => {
    expect(recordCoversDueDate({ targetDay: "2026-10-12", daysUntilDue: 3 }, dueDate)).toBe(
      expected,
    );
  });

  it("lets dueDate win over the undated fields", () => {
    expect(
      recordCoversDueDate(
        { dueDate: "2026-10-20", targetDay: "2026-10-12", daysUntilDue: 3 },
        "2026-10-15",
      ),
    ).toBe(false);
    expect(
      recordCoversDueDate(
        { dueDate: "2026-10-15", targetDay: "2026-10-01", daysUntilDue: 1 },
        "2026-10-15",
      ),
    ).toBe(true);
  });

  it.each([
    [{}],
    [{ dueDate: "" }],
    [{ targetDay: "2026-10-12" }],
    [{ daysUntilDue: 3 }],
    [{ targetDay: "2026-02-30", daysUntilDue: 3 }],
    [{ targetDay: "2026-10-12", daysUntilDue: 1.5 }],
    [{ targetDay: "2026-10-12", daysUntilDue: "3" }],
  ])("returns false for missing or malformed fields: %j", (record) => {
    expect(recordCoversDueDate(record, "2026-10-15")).toBe(false);
  });
});

describe("reminderRecordId", () => {
  const sample = {
    assessmentId: "a1",
    targetDay: "2026-10-09",
    daysUntilDue: 1,
    dueDate: "2026-10-10",
    dueTime: "23:59",
  };

  it("builds the plain ID when untaken", () => {
    expect(reminderRecordId("u1", sample)).toBe("u1_a1_2026-10-09");
    expect(reminderRecordId("u1", sample, new Set(["u1_a1_2026-10-08"]))).toBe("u1_a1_2026-10-09");
  });

  it("appends the due date when the base ID is already taken", () => {
    expect(reminderRecordId("u1", sample, new Set(["u1_a1_2026-10-09"]))).toBe(
      "u1_a1_2026-10-09_2026-10-10",
    );
  });
});

const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

describe("resolveTimeZone", () => {
  it.each([
    ["America/Toronto"],
    ["Pacific/Auckland"],
    ["Asia/Kolkata"],
    ["Asia/Calcutta"],
    ["UTC"],
  ])("keeps a valid zone: %s", (zone) => {
    expect(resolveTimeZone(zone)).toBe(zone);
  });

  it.each([[undefined], [null], [""], ["Mars/Base"], [42]])(
    "falls back to Toronto for %j",
    (value) => {
      expect(resolveTimeZone(value)).toBe(DEFAULT_TIME_ZONE);
      expect(DEFAULT_TIME_ZONE).toBe("America/Toronto");
    },
  );
});

describe("nextReminderRun", () => {
  it.each([
    ["Toronto, 09:35 EDT: tomorrow", "America/Toronto", utc(10, 12, 13, 35), utc(10, 13, 13, 30)],
    ["Toronto, 09:00 EDT: today", "America/Toronto", utc(10, 12, 13), utc(10, 12, 13, 30)],
    // The run at 09:30 exactly sends that day's reminders itself
    ["Toronto, 09:30 EDT: tomorrow", "America/Toronto", utc(10, 12, 13, 30), utc(10, 13, 13, 30)],
    ["Auckland, 09:35 NZDT", "Pacific/Auckland", utc(10, 11, 20, 35), utc(10, 12, 20, 30)],
    ["Kolkata, 09:35 IST", "Asia/Kolkata", utc(10, 12, 4, 5), utc(10, 13, 4)],
    ["UTC, 09:35", "UTC", utc(10, 12, 9, 35), utc(10, 13, 9, 30)],
  ])("%s", (_case, zone, now, expected) => {
    expect(nextReminderRun(zone, now)).toEqual(expected);
  });

  it.each([
    [
      "Toronto, Mar 7 EST to Mar 8 EDT (23 hours)",
      "America/Toronto",
      utc(3, 7, 14, 35),
      utc(3, 8, 13, 30),
    ],
    [
      "Toronto, Oct 31 EDT to Nov 1 EST (25 hours)",
      "America/Toronto",
      utc(10, 31, 13, 35),
      utc(11, 1, 14, 30),
    ],
    [
      "Auckland, Sep 26 NZST to Sep 27 NZDT",
      "Pacific/Auckland",
      utc(9, 25, 21, 35),
      utc(9, 26, 20, 30),
    ],
    [
      "Auckland, Apr 4 NZDT to Apr 5 NZST",
      "Pacific/Auckland",
      utc(4, 3, 20, 35),
      utc(4, 4, 21, 30),
    ],
  ])("crosses a 2026 DST switch: %s", (_case, zone, now, expected) => {
    expect(nextReminderRun(zone, now)).toEqual(expected);
  });

  it("comes back sooner while a failed send waits for its retry", () => {
    // 09:35 EDT: 20 minutes, not tomorrow's 09:30
    expect(nextReminderRun("America/Toronto", utc(10, 12, 13, 35), true)).toEqual(
      utc(10, 12, 13, 55),
    );
  });

  it("never waits past the next 9:30 for a retry", () => {
    // 09:20 EDT: today's slot comes before the retry delay is up
    expect(nextReminderRun("America/Toronto", utc(10, 12, 13, 20), true)).toEqual(
      utc(10, 12, 13, 30),
    );
  });

  it("is always after now, so a second call at the same moment finds the user not due", () => {
    for (const zone of ["America/Toronto", "Pacific/Auckland", "Asia/Kolkata", "UTC"]) {
      // Every 15 minutes across both Toronto DST weekends
      for (const start of [utc(3, 7, 0), utc(10, 31, 0)]) {
        for (let step = 0; step < 4 * 72; step++) {
          const now = new Date(start.getTime() + step * 15 * 60 * 1000);
          for (const retryPending of [false, true]) {
            const next = nextReminderRun(zone, now, retryPending).getTime();
            expect(next).toBeGreaterThan(now.getTime());
            expect(next - now.getTime()).toBeLessThanOrEqual(25 * 60 * 60 * 1000);
          }
        }
      }
    }
  });
});

describe("dueInstant", () => {
  it.each([
    // Toronto before, on, and after Mar 8 2026 spring forward (EST UTC-5 -> EDT UTC-4)
    ["Toronto Mar 7 EST", "2026-03-07", "23:59", "America/Toronto", utc(3, 8, 4, 59)],
    // Skipped 02:30 on Mar 8 moves forward an hour to 03:30 EDT (07:30 UTC)
    ["Toronto Mar 8 skipped 02:30", "2026-03-08", "02:30", "America/Toronto", utc(3, 8, 7, 30)],
    ["Toronto Mar 8 EDT", "2026-03-08", "23:59", "America/Toronto", utc(3, 9, 3, 59)],
    ["Toronto Mar 9 EDT", "2026-03-09", "14:00", "America/Toronto", utc(3, 9, 18, 0)],
    // Toronto before, on, and after Nov 1 2026 fall back (EDT UTC-4 -> EST UTC-5)
    ["Toronto Oct 31 EDT", "2026-10-31", "23:59", "America/Toronto", utc(11, 1, 3, 59)],
    // Repeated 01:30 on Nov 1 resolves to the first occurrence (01:30 EDT = 05:30 UTC)
    ["Toronto Nov 1 repeated 01:30", "2026-11-01", "01:30", "America/Toronto", utc(11, 1, 5, 30)],
    ["Toronto Nov 1 EST", "2026-11-01", "23:59", "America/Toronto", utc(11, 2, 4, 59)],
    ["Toronto Nov 2 EST", "2026-11-02", "09:00", "America/Toronto", utc(11, 2, 14, 0)],
    // Other zones
    ["Auckland NZDT (UTC+13)", "2026-10-15", "09:00", "Pacific/Auckland", utc(10, 14, 20, 0)],
    ["Kolkata IST (UTC+5:30)", "2026-10-15", "23:59", "Asia/Kolkata", utc(10, 15, 18, 29)],
    ["UTC", "2026-10-15", "12:30", "UTC", utc(10, 15, 12, 30)],
  ])("%s", (_label, date, time, zone, expected) => {
    expect(dueInstant(date, time, zone)).toEqual(expected);
  });

  it("defaults a missing or empty time to 23:59 in the user's zone", () => {
    expect(dueInstant("2026-10-15", "", "America/Toronto")).toEqual(utc(10, 16, 3, 59));
    expect(dueInstant("2026-10-15", undefined, "UTC")).toEqual(utc(10, 15, 23, 59));
  });

  it.each([["2026-02-30"], ["2026-13-01"], ["TBA"], [""], [null], [undefined]])(
    "returns null for an impossible or missing date: %j",
    (dueDate) => {
      expect(dueInstant(dueDate, "12:00", "America/Toronto")).toBeNull();
    },
  );
});

describe("due times read in the school's zone", () => {
  const school = "America/Toronto";
  // 11:59 PM Oct 15 in Toronto
  const due = assessment();

  it("sends nothing once it is due, three hours before the device's own midnight", () => {
    // Oct 15, 9:00 PM in Vancouver
    expect(run("America/Vancouver", utc(10, 16, 4, 0), [due], { daysBefore: 0 }, school)).toEqual(
      [],
    );
  });

  it("carries the date and time where the student is", () => {
    // Oct 15, 9:35 AM in Vancouver
    expect(run("America/Vancouver", utc(10, 15, 16, 35), [due], { daysBefore: 0 }, school)).toEqual(
      [
        {
          assessmentId: "a1",
          targetDay: "2026-10-15",
          daysUntilDue: 0,
          dueDate: "2026-10-15",
          dueTime: "23:59",
          local: { dueDate: "2026-10-15", dueTime: "20:59", zone: "PDT" },
        },
      ],
    );
  });

  it("counts from the day it is due where the student is, keeping the stored date", () => {
    // Oct 15, 9:35 AM in India, where it is due on the 16th at 9:29 AM
    const [reminder] = run("Asia/Kolkata", utc(10, 15, 4, 5), [due], { daysBefore: 1 }, school);
    expect(reminder).toMatchObject({
      targetDay: "2026-10-15",
      daysUntilDue: 1,
      dueDate: "2026-10-15",
      local: { dueDate: "2026-10-16", dueTime: "09:29", zone: "GMT+5:30" },
    });
  });

  it("gives no local time where the clocks agree", () => {
    const [reminder] = run("America/New_York", utc(10, 12, 13, 35), [due], {}, school);
    expect(reminder).not.toHaveProperty("local");
  });

  it("reads a stored date two days ahead of the student's own", () => {
    // Kiritimati is 25 hours ahead of Pago Pago; Oct 14, 10:00 AM in Pago Pago
    const now = utc(10, 14, 21, 0);
    const { from, to } = reminderDueDates("Pacific/Pago_Pago", now, 1, "Pacific/Kiritimati");
    expect(from <= "2026-10-17" && "2026-10-17" <= to).toBe(true);
    const early = assessment({ dueDate: "2026-10-17", dueTime: "00:00" });
    expect(
      ids(run("Pacific/Pago_Pago", now, [early], { daysBefore: 1 }, "Pacific/Kiritimati")),
    ).toEqual(["a1"]);
  });

  it("is the instant the school's zone gives", () => {
    expect(dueInstant("2026-10-15", "23:59", "America/Vancouver", school)).toEqual(
      utc(10, 16, 3, 59),
    );
  });
});
