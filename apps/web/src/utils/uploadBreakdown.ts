import { resolveCourseColor } from "../constants/courseColors";
import type { ExtractionResult } from "../types/upload";

type CourseBreakdown = NonNullable<ExtractionResult["courseBreakdown"]>;

/**
 * The courses of an upload result with the color each one has in the semester: the stored color
 * when the student picked one, otherwise the course's default.
 */
export const withCourseColors = (
  breakdown: CourseBreakdown,
  courseColors: Record<string, string>,
): Array<{ courseName: string; assessmentCount: number; color: string }> =>
  breakdown.map((course) => ({
    ...course,
    color: resolveCourseColor(courseColors[course.courseName], course.courseName),
  }));
