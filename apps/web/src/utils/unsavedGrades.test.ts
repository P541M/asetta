import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import { unsavedGradesText } from "./unsavedGrades";

const assessments = [
  makeAssessment({ id: "a1", courseName: "CIS 3760", assignmentName: "Lab 1" }),
  makeAssessment({ id: "a2", courseName: "CIS 3760", assignmentName: "Lab 2" }),
  makeAssessment({ id: "a3", courseName: "MATH 1200", assignmentName: "Quiz 1" }),
];

describe("unsavedGradesText", () => {
  it("is null with no refused IDs or only deleted IDs", () => {
    expect(unsavedGradesText([], assessments, "CIS 3760")).toBeNull();
    expect(unsavedGradesText(["gone"], assessments, "CIS 3760")).toBeNull();
  });

  it("names one unsaved assessment in the open course without repeating the course", () => {
    const text = unsavedGradesText(["a1"], assessments, "CIS 3760");
    expect(text).toContain("Lab 1");
    expect(text).not.toContain("CIS 3760");
  });

  it("names two unsaved assessments in the open course", () => {
    const text = unsavedGradesText(["a1", "a2"], assessments, "CIS 3760");
    expect(text).toContain("Lab 1 and Lab 2");
    expect(text).not.toContain("CIS 3760");
  });

  it("adds the course name for work outside the open course and on the course list", () => {
    expect(unsavedGradesText(["a3"], assessments, "CIS 3760")).toContain("Quiz 1 (MATH 1200)");
    expect(unsavedGradesText(["a1"], assessments, null)).toContain("Lab 1 (CIS 3760)");
  });

  it("gives a count for three or more unsaved assessments", () => {
    const text = unsavedGradesText(["a1", "a2", "a3"], assessments, "CIS 3760");
    expect(text).toContain("3 assessments");
  });
});
