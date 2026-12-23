import { describe, expect, it } from "vitest";
import type { Assessment } from "@/types/assessment";
import { computeTotalWeight } from "@/utils/gradeCalculations";
import { assessmentFromDoc } from "@/utils/semesterAssessments";
import { semesterToOpen, sortSemesters } from "@/utils/semesterOrder";
import { sampleDocs } from "./sample-student.mjs";

const docsOn = (today: Date) => sampleDocs(today, "America/Toronto");
const assessmentsOn = (today: Date): Assessment[] =>
  docsOn(today)
    .filter(({ path }) => path.includes("/assessments/"))
    .map(({ path, data }) => assessmentFromDoc(path.split("/").pop() ?? "", data));

describe("sampleDocs", () => {
  it("gives every course regular weights that add up to 100", () => {
    const byCourse = new Map<string, Assessment[]>();
    for (const assessment of assessmentsOn(new Date(2026, 9, 15))) {
      const list = byCourse.get(assessment.courseName) ?? [];
      list.push(assessment);
      byCourse.set(assessment.courseName, list);
    }
    const totals = [...byCourse.values()].map((list) => computeTotalWeight(list));
    expect(totals).toEqual([100, 100, 100, 100]);
  });

  it("counts due dates from today, across a year's end", () => {
    const dates = assessmentsOn(new Date(2026, 11, 31, 23, 30)).map(({ dueDate }) => dueDate);
    expect(dates).toContain("2026-12-31");
    expect(dates).toContain("2027-01-01");
    expect(dates).toContain("2026-12-29");
  });

  it("names the current and next semester from the month", () => {
    const names = (today: Date) =>
      docsOn(today)
        .filter(({ path }) => /^semesters\/[^/]+$/.test(path))
        .map(({ data }) => (data as { name: string }).name);
    expect(names(new Date(2026, 11, 21))).toEqual(["Fall 2026", "Winter 2027"]);
    expect(names(new Date(2027, 0, 5))).toEqual(["Winter 2027", "Summer 2027"]);
    expect(names(new Date(2027, 7, 31))).toEqual(["Summer 2027", "Fall 2027"]);
  });

  it("opens the current semester when none is remembered", () => {
    const semesters = docsOn(new Date(2026, 9, 15))
      .filter(({ path }) => /^semesters\/[^/]+$/.test(path))
      .map(({ path, data }) => ({ id: path.split("/")[1], ...data }));
    expect(semesterToOpen(sortSemesters(semesters), null)?.id).toBe("current");
  });
});
