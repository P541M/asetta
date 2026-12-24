import { describe, expect, it } from "vitest";
import { resolveCourseColor } from "../constants/courseColors";
import { withCourseColors } from "./uploadBreakdown";

describe("withCourseColors", () => {
  it("uses the stored color for a course the student gave one", () => {
    const courses = withCourseColors(
      [
        { courseName: "CIS 2750", assessmentCount: 2 },
        { courseName: "MATH 2010", assessmentCount: 1 },
      ],
      { "CIS 2750": "#3b82f6" },
    );
    expect(courses).toEqual([
      { courseName: "CIS 2750", assessmentCount: 2, color: "#3B82F6" },
      {
        courseName: "MATH 2010",
        assessmentCount: 1,
        color: resolveCourseColor(undefined, "MATH 2010"),
      },
    ]);
  });

  it("falls back to the default color for a new course", () => {
    const [course] = withCourseColors([{ courseName: "NEW 101", assessmentCount: 3 }], {});
    expect(course.color).toBe(resolveCourseColor(undefined, "NEW 101"));
  });
});
