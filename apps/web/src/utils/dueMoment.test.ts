import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import { formatDue, parseLocalDateTime } from "./dateUtils";
import { dueDay, dueMoment, dueText, dueTimeText, inSchoolZone, isElsewhere } from "./dueMoment";

const inToronto = process.env.TZ === "America/Toronto";
const now = new Date(2026, 9, 1);
const assessment = makeAssessment({ dueDate: "2026-10-15", dueTime: "23:59" });
const read = inSchoolZone(assessment, "America/Toronto");

/** A time of day as this machine's locale writes it. */
const clock = (hours: number, minutes: number) =>
  new Date(2026, 9, 15, hours, minutes).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

describe("inSchoolZone", () => {
  it("returns the same object without a school zone", () => {
    expect(inSchoolZone(assessment, null)).toBe(assessment);
  });

  it("gives a placeholder date and malformed text no moment", () => {
    const flagged = makeAssessment({ needsReview: true });
    expect(inSchoolZone(flagged, "America/Toronto")).toBe(flagged);
    const malformed = makeAssessment({ dueTime: "late" });
    expect(inSchoolZone(malformed, "America/Toronto")).toBe(malformed);
  });

  it("reads the stored date and time in the school's zone", () => {
    expect(read.dueAt?.getTime()).toBe(Date.UTC(2026, 9, 16, 3, 59));
    expect(dueMoment(read)).toEqual(read.dueAt);
    expect(inSchoolZone(assessment, "Asia/Kolkata").dueAt?.getTime()).toBe(
      Date.UTC(2026, 9, 15, 18, 29),
    );
  });
});

describe("dueMoment", () => {
  it("is the stored time on this clock without a school zone", () => {
    expect(dueMoment(assessment)).toEqual(parseLocalDateTime("2026-10-15", "23:59"));
    expect(isElsewhere(assessment)).toBe(false);
  });
});

describe.runIf(inToronto)("on a device in the school's zone", () => {
  it("reads as it did", () => {
    expect(isElsewhere(read)).toBe(false);
    expect(dueDay(read)).toBe("2026-10-15");
    expect(dueText(read, true, now)).toBe(formatDue("2026-10-15", "23:59", now));
    expect(dueText(read, false, now)).toBe(formatDue("2026-10-15", null, now));
    expect(dueTimeText(read)).toBeNull();
  });

  it("shows another time of day without a zone name", () => {
    const morning = inSchoolZone(makeAssessment({ dueTime: "09:00" }), "America/Toronto");
    expect(dueTimeText(morning)).toBe(clock(9, 0));
  });
});

describe.runIf(!inToronto)("on a device elsewhere", () => {
  it("is on the device's own day, at its own time, naming the zone", () => {
    expect(isElsewhere(read)).toBe(true);
    expect(dueDay(read)).toBe("2026-10-16");
    expect(dueText(read, true, now)).toContain("9:29");
    expect(dueText(read, true, now)).toContain("GMT+5:30");
    expect(dueText(read, false, now)).toContain("16");
    expect(dueText(read, false, now)).not.toContain("GMT");
    expect(dueTimeText(read)).toContain("GMT+5:30");
    expect(dueTimeText(read, false)).not.toContain("GMT");
  });

  it("shows a time that is the end of the day on this clock", () => {
    // 2:29 PM in Toronto is 11:59 PM in India
    const endHere = inSchoolZone(makeAssessment({ dueTime: "14:29" }), "America/Toronto");
    expect(dueTimeText(endHere, false)).toBe(clock(23, 59));
  });
});
