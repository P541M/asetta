import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import { generateCalendarFeed, generateICSFile } from "./icsGenerator";

/** Each VEVENT's own lines, stopping at its alarm (which has a DESCRIPTION of its own). */
const eventLines = (ics: string): string[][] =>
  ics
    .split("BEGIN:VEVENT\r\n")
    .slice(1)
    .map((block) => block.split("BEGIN:VALARM")[0].split("\r\n"));

const field = (lines: string[], name: string): string | undefined =>
  lines.find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1);

/** "20261015T235900" as a number, so two stamps compare in order. */
const stampValue = (stamp: string) => Number(stamp.replace("T", ""));

/** DTSTAMP is UTC by spec, so the test clock is built in UTC. */
const NOW = new Date(Date.UTC(2026, 9, 11, 16, 5, 9));

const SEMESTER_ID = "sem-fall-2026";

const onlyEvent = (overrides: Parameters<typeof makeAssessment>[0]) =>
  eventLines(generateICSFile([makeAssessment(overrides)], SEMESTER_ID, "Fall 2026", NOW))[0];

/** The calendar with folded lines joined back (RFC 5545 unfolding). */
const unfold = (ics: string) => ics.replaceAll("\r\n ", "");

/** A property of the calendar itself, not of an event. */
const calendarField = (ics: string, name: string): string | undefined => {
  const lines = unfold(ics).split("\r\n");
  return lines.find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1);
};

describe("generateICSFile", () => {
  it("wraps the events in a calendar named after the semester", () => {
    const ics = generateICSFile([], SEMESTER_ID, "Fall 2026", NOW);
    expect(ics).toBe(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Asetta//Fall 2026 Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-RELCALID:sem-fall-2026@asetta.app",
        "END:VCALENDAR",
      ].join("\r\n") + "\r\n",
    );
  });

  it("separates lines with CRLF only", () => {
    const ics = generateICSFile([makeAssessment()], SEMESTER_ID, "Fall 2026", NOW);
    expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("writes one event per assessment", () => {
    const ics = generateICSFile(
      [makeAssessment({ id: "a1" }), makeAssessment({ id: "a2" })],
      SEMESTER_ID,
      "Fall 2026",
      NOW,
    );
    expect(eventLines(ics)).toHaveLength(2);
  });

  it("leaves out assessments whose due date still needs review", () => {
    const ics = generateICSFile(
      [
        makeAssessment({ id: "ok", assignmentName: "Midterm" }),
        makeAssessment({
          id: "placeholder",
          assignmentName: "Research participation",
          needsReview: true,
        }),
      ],
      SEMESTER_ID,
      "Fall 2026",
      NOW,
    );
    const events = eventLines(ics);
    expect(events).toHaveLength(1);
    expect(field(events[0], "UID")).toBe("ok@asetta.app");
  });

  it("starts five minutes before the due moment in floating local time, the same in every zone", () => {
    const lines = onlyEvent({ dueDate: "2026-10-15", dueTime: "14:30" });
    expect(field(lines, "DTSTART")).toBe("20261015T142500");
  });

  it("ends at the due moment", () => {
    const lines = onlyEvent({ dueDate: "2026-10-15", dueTime: "14:30" });
    expect(field(lines, "DTEND")).toBe("20261015T143000");
  });

  it("builds the UID from the assessment id", () => {
    expect(field(onlyEvent({ id: "abc123" }), "UID")).toMatch(/^abc123@/);
  });

  it("summarizes as course and assessment", () => {
    const lines = onlyEvent({ courseName: "CIS 3760", assignmentName: "Lab 2" });
    expect(field(lines, "SUMMARY")).toBe("CIS 3760: Lab 2");
  });

  it("lists the weight and status, with the newline escaped", () => {
    const lines = onlyEvent({ weight: 15, status: "In progress" });
    expect(field(lines, "DESCRIPTION")).toBe("Weight: 15%\\nStatus: In progress");
  });

  it("marks bonus work in the description", () => {
    const lines = onlyEvent({ weight: 5, isBonus: true, status: "Not started" });
    expect(field(lines, "DESCRIPTION")).toBe("Weight: 5% (bonus)\\nStatus: Not started");
  });

  it("marks best-of groups in the description", () => {
    const lines = onlyEvent({
      weight: 2.5,
      bestOf: { group: "q", count: 8, of: 10 },
      status: "Not started",
    });
    expect(field(lines, "DESCRIPTION")).toBe("Weight: 2.5% (best 8 of 10)\\nStatus: Not started");
  });

  it("adds a display alarm 55 minutes before start (one hour before the deadline)", () => {
    const ics = generateICSFile([makeAssessment()], SEMESTER_ID, "Fall 2026", NOW);
    expect(ics).toContain("BEGIN:VALARM\r\nTRIGGER:-PT55M\r\nACTION:DISPLAY\r\n");
  });

  it("ends a 23:59 event no earlier than it starts", () => {
    const lines = onlyEvent({ dueDate: "2026-10-15", dueTime: "23:59" });
    const start = field(lines, "DTSTART")!;
    const end = field(lines, "DTEND") ?? start;
    expect(stampValue(end)).toBeGreaterThanOrEqual(stampValue(start));
  });

  it("stamps every event with DTSTAMP (RFC 5545)", () => {
    expect(field(onlyEvent({}), "DTSTAMP")).toBeDefined();
  });

  it("escapes commas, semicolons and backslashes in SUMMARY", () => {
    const lines = onlyEvent({ courseName: "Math, Stats; Intro\\Labs", assignmentName: "Quiz 1" });
    expect(field(lines, "SUMMARY")).toBe(String.raw`Math\, Stats\; Intro\\Labs: Quiz 1`);
  });

  it("folds lines longer than 75 octets", () => {
    const ics = generateICSFile(
      [makeAssessment({ assignmentName: "x".repeat(120) })],
      SEMESTER_ID,
      "Fall 2026",
      NOW,
    );
    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("keeps a 23:59 event on its own day", () => {
    const lines = onlyEvent({ id: "late-1", dueDate: "2026-10-15", dueTime: "23:59" });
    expect(field(lines, "UID")).toBe("late-1@asetta.app");
    expect(field(lines, "DTSTART")).toBe("20261015T235400");
    expect(field(lines, "DTEND")).toBe("20261015T235900");
  });

  it("starts a midnight event five minutes earlier on the previous day", () => {
    const lines = onlyEvent({ dueDate: "2026-10-16", dueTime: "00:00" });
    expect(field(lines, "DTSTART")).toBe("20261015T235500");
    expect(field(lines, "DTEND")).toBe("20261016T000000");
  });

  it("rolls a New Year's midnight start back into the previous year and keeps 23:59 in the same year", () => {
    const newYearMidnight = onlyEvent({ dueDate: "2027-01-01", dueTime: "00:00" });
    expect(field(newYearMidnight, "DTSTART")).toBe("20261231T235500");
    expect(field(newYearMidnight, "DTEND")).toBe("20270101T000000");

    const newYearsEve = onlyEvent({ dueDate: "2026-12-31", dueTime: "23:59" });
    expect(field(newYearsEve, "DTSTART")).toBe("20261231T235400");
    expect(field(newYearsEve, "DTEND")).toBe("20261231T235900");
  });

  it.each([
    ["2026-03-08", "02:30", "20260308T022500", "20260308T023000"],
    ["2026-11-01", "01:30", "20261101T012500", "20261101T013000"],
  ])("keeps %s %s as wall-clock time on a DST weekend", (dueDate, dueTime, start, end) => {
    const lines = onlyEvent({ dueDate, dueTime });
    expect(field(lines, "DTSTART")).toBe(start);
    expect(field(lines, "DTEND")).toBe(end);
  });

  it("pads an unpadded due time", () => {
    const lines = onlyEvent({ dueDate: "2026-10-15", dueTime: "9:05" });
    expect(field(lines, "DTSTART")).toBe("20261015T090000");
    expect(field(lines, "DTEND")).toBe("20261015T090500");
  });

  it("stamps DTSTAMP in UTC from the moment the file is made", () => {
    expect(field(onlyEvent({}), "DTSTAMP")).toBe("20261011T160509Z");
  });

  it("escapes newlines in SUMMARY", () => {
    const lines = onlyEvent({ assignmentName: "Lab 2\nPart B" });
    expect(field(lines, "SUMMARY")).toBe(String.raw`CIS 3760: Lab 2\nPart B`);
  });

  it("escapes the semester name in PRODID", () => {
    const ics = generateICSFile([], SEMESTER_ID, "Fall, 2026; Year 2", NOW);
    expect(ics).toContain(String.raw`PRODID:-//Asetta//Fall\, 2026\; Year 2 Calendar//EN`);
  });

  it("unfolds back to the original line", () => {
    const ics = generateICSFile(
      [makeAssessment({ assignmentName: "x".repeat(120) })],
      SEMESTER_ID,
      "Fall 2026",
      NOW,
    );
    expect(field(eventLines(unfold(ics))[0], "SUMMARY")).toBe(`CIS 3760: ${"x".repeat(120)}`);
  });

  it("counts octets, not characters, and never splits a character when folding", () => {
    const name = `${"é".repeat(40)}${"🎓".repeat(12)}`;
    const ics = generateICSFile(
      [makeAssessment({ assignmentName: name })],
      SEMESTER_ID,
      "Fall 2026",
      NOW,
    );
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
      // A split surrogate pair would come back as U+FFFD
      expect(decoder.decode(encoder.encode(line))).toBe(line);
    }
    expect(field(eventLines(unfold(ics))[0], "SUMMARY")).toBe(`CIS 3760: ${name}`);
  });

  it("marks the export as a published calendar", () => {
    const ics = generateICSFile([], SEMESTER_ID, "Fall 2026", NOW);
    expect(calendarField(ics, "METHOD")).toBe("PUBLISH");
  });

  it("names the calendar by the semester id, the same on every export of that semester", () => {
    const first = generateICSFile([makeAssessment()], SEMESTER_ID, "Fall 2026", NOW);
    const later = generateICSFile(
      [makeAssessment({ dueDate: "2026-11-20" })],
      SEMESTER_ID,
      "Fall 2026",
      new Date(Date.UTC(2026, 9, 20, 12, 0, 0)),
    );
    expect(calendarField(first, "X-WR-RELCALID")).toBe("sem-fall-2026@asetta.app");
    expect(calendarField(later, "X-WR-RELCALID")).toBe("sem-fall-2026@asetta.app");
  });

  it("gives different semesters different calendar ids", () => {
    const fall = generateICSFile([], "sem-fall-2026", "Fall 2026", NOW);
    const winter = generateICSFile([], "sem-winter-2027", "Winter 2027", NOW);
    expect(calendarField(winter, "X-WR-RELCALID")).not.toBe(calendarField(fall, "X-WR-RELCALID"));
  });

  it("escapes the semester id in X-WR-RELCALID", () => {
    const ics = generateICSFile([], "sem;1,2", "Fall 2026", NOW);
    expect(calendarField(ics, "X-WR-RELCALID")).toBe(String.raw`sem\;1\,2@asetta.app`);
  });

  it("keeps the UID on asetta.app, so a re-import updates events instead of duplicating them", () => {
    expect(field(onlyEvent({ id: "abc123" }), "UID")).toBe("abc123@asetta.app");
  });
});

describe("generateCalendarFeed", () => {
  const DUE = new Date(Date.UTC(2026, 9, 16, 3, 59, 0));
  const MAX = 1_000_000;

  const onlyFeedEvent = (overrides: Parameters<typeof makeAssessment>[0] = {}, dueAt: Date = DUE) =>
    eventLines(
      generateCalendarFeed([{ assessment: makeAssessment(overrides), dueAt }], NOW, MAX),
    )[0];

  it("writes the subscription calendar header with refresh hints", () => {
    const ics = generateCalendarFeed([], NOW, MAX);
    expect(ics).toBe(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Asetta//Calendar//EN",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:Asetta",
        "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
        "X-PUBLISHED-TTL:PT6H",
        "END:VCALENDAR",
      ].join("\r\n") + "\r\n",
    );
  });

  it("writes DTSTART, DTEND and DTSTAMP as exact UTC instants with Z", () => {
    const lines = onlyFeedEvent({}, new Date(Date.UTC(2026, 9, 16, 3, 59, 0)));
    expect(field(lines, "DTSTAMP")).toBe("20261011T160509Z");
    expect(field(lines, "DTSTART")).toBe("20261016T035400Z");
    expect(field(lines, "DTEND")).toBe("20261016T035900Z");
  });

  it("adds a display alarm 55 minutes before start (one hour before the deadline)", () => {
    const ics = generateCalendarFeed([{ assessment: makeAssessment(), dueAt: DUE }], NOW, MAX);
    expect(ics).toContain("BEGIN:VALARM\r\nTRIGGER:-PT55M\r\nACTION:DISPLAY\r\n");
  });

  it("keeps the same UID when an assessment's due date changes", () => {
    const before = onlyFeedEvent({ id: "exam-1" }, new Date(Date.UTC(2026, 9, 16, 3, 59, 0)));
    const after = onlyFeedEvent({ id: "exam-1" }, new Date(Date.UTC(2026, 9, 20, 14, 0, 0)));
    expect(field(before, "UID")).toBe("exam-1@asetta.app");
    expect(field(after, "UID")).toBe("exam-1@asetta.app");
  });

  it("writes weight only in DESCRIPTION, with bonus and best-of notes, and never status, mark or notes", () => {
    const regular = onlyFeedEvent({
      weight: 20,
      status: "Submitted",
      mark: 92,
      notes: "Secret study note",
    });
    expect(field(regular, "DESCRIPTION")).toBe("Weight: 20%");

    const fullFeed = generateCalendarFeed(
      [
        {
          assessment: makeAssessment({
            weight: 20,
            status: "In progress",
            mark: 88,
            notes: "Private note text",
          }),
          dueAt: DUE,
        },
      ],
      NOW,
      MAX,
    );
    expect(fullFeed).not.toContain("Status:");
    expect(fullFeed).not.toContain("In progress");
    expect(fullFeed).not.toContain("88");
    expect(fullFeed).not.toContain("Private note text");

    const bonus = onlyFeedEvent({ weight: 5, isBonus: true });
    expect(field(bonus, "DESCRIPTION")).toBe("Weight: 5% (bonus)");

    const bestOf = onlyFeedEvent({ weight: 2.5, bestOf: { group: "q", count: 8, of: 10 } });
    expect(field(bestOf, "DESCRIPTION")).toBe("Weight: 2.5% (best 8 of 10)");
  });

  it("leaves out assessments whose due date still needs review", () => {
    const ics = generateCalendarFeed(
      [
        { assessment: makeAssessment({ id: "ok" }), dueAt: DUE },
        { assessment: makeAssessment({ id: "flag", needsReview: true }), dueAt: DUE },
      ],
      NOW,
      MAX,
    );
    const events = eventLines(ics);
    expect(events).toHaveLength(1);
    expect(field(events[0], "UID")).toBe("ok@asetta.app");
  });

  it("escapes special characters and strips control characters other than tab and line breaks", () => {
    const lines = onlyFeedEvent({
      courseName: "Math, Stats\x00; Intro\\1",
      assignmentName: "Lab\x07 1\tPart\x1f A\nB\x7f",
    });
    expect(field(lines, "SUMMARY")).toBe(String.raw`Math\, Stats\; Intro\\1: Lab 1	Part A\nB`);
  });

  it("folds lines at 75 octets without splitting multi-byte characters", () => {
    const name = `${"é".repeat(40)}${"漢".repeat(15)}`;
    const ics = generateCalendarFeed(
      [{ assessment: makeAssessment({ assignmentName: name }), dueAt: DUE }],
      NOW,
      MAX,
    );
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
      expect(decoder.decode(encoder.encode(line))).toBe(line);
    }
    expect(field(eventLines(unfold(ics))[0], "SUMMARY")).toBe(`CIS 3760: ${name}`);
  });

  it("orders events chronologically regardless of input order", () => {
    const ics = generateCalendarFeed(
      [
        { assessment: makeAssessment({ id: "late" }), dueAt: new Date(Date.UTC(2026, 10, 1, 0)) },
        { assessment: makeAssessment({ id: "early" }), dueAt: new Date(Date.UTC(2026, 8, 15, 0)) },
        { assessment: makeAssessment({ id: "mid" }), dueAt: new Date(Date.UTC(2026, 9, 10, 0)) },
      ],
      NOW,
      MAX,
    );
    expect(eventLines(ics).map((lines) => field(lines, "UID"))).toEqual([
      "early@asetta.app",
      "mid@asetta.app",
      "late@asetta.app",
    ]);
  });

  it("drops the earliest events to stay within maxBytes while keeping the latest ones", () => {
    const items = [
      {
        assessment: makeAssessment({ id: "e1", assignmentName: "First" }),
        dueAt: new Date(Date.UTC(2026, 8, 1)),
      },
      {
        assessment: makeAssessment({ id: "e2", assignmentName: "Second" }),
        dueAt: new Date(Date.UTC(2026, 9, 1)),
      },
      {
        assessment: makeAssessment({ id: "e3", assignmentName: "Third" }),
        dueAt: new Date(Date.UTC(2026, 10, 1)),
      },
    ];
    const full = generateCalendarFeed(items, NOW, MAX);
    const twoOnly = generateCalendarFeed(items.slice(1), NOW, MAX);
    const encoder = new TextEncoder();
    const limit = encoder.encode(twoOnly).length;

    expect(encoder.encode(full).length).toBeGreaterThan(limit);
    const capped = generateCalendarFeed(items, NOW, limit);
    expect(encoder.encode(capped).length).toBeLessThanOrEqual(limit);
    expect(eventLines(capped).map((lines) => field(lines, "UID"))).toEqual([
      "e2@asetta.app",
      "e3@asetta.app",
    ]);
  });

  it("ends a 23:59 UTC deadline at the due time instead of running past midnight", () => {
    const dueAt = new Date(Date.UTC(2026, 9, 15, 23, 59, 0));
    const lines = onlyFeedEvent({ id: "late-feed-1" }, dueAt);
    expect(field(lines, "UID")).toBe("late-feed-1@asetta.app");
    expect(field(lines, "DTSTART")).toBe("20261015T235400Z");
    expect(field(lines, "DTEND")).toBe("20261015T235900Z");
  });

  it("starts a midnight UTC deadline five minutes earlier on the previous day", () => {
    const midnight = new Date(Date.UTC(2027, 0, 1, 0, 0, 0));
    const lines = onlyFeedEvent({ id: "ny-feed-1" }, midnight);
    expect(field(lines, "UID")).toBe("ny-feed-1@asetta.app");
    expect(field(lines, "DTSTART")).toBe("20261231T235500Z");
    expect(field(lines, "DTEND")).toBe("20270101T000000Z");
  });
});

describe("generateICSFile with a school zone", () => {
  it("writes the exact moment in UTC", () => {
    const event = onlyEvent({
      dueDate: "2026-10-15",
      dueTime: "23:59",
      dueAt: new Date(Date.UTC(2026, 9, 16, 3, 59)),
    });
    expect(field(event, "DTSTART")).toBe("20261016T035400Z");
    expect(field(event, "DTEND")).toBe("20261016T035900Z");
  });
});
