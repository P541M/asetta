import type { DocumentData } from "firebase/firestore";
import { isValidCourseColor } from "../constants/courseColors";
import type { CoursePreferences } from "../types/coursePreferences";

// Only the values the rules accept: one bad stored value would fail the whole rename
const validPreferences = ({ color, targetGrade }: DocumentData): Partial<CoursePreferences> => ({
  ...(isValidCourseColor(color) ? { color: color.toUpperCase() } : {}),
  ...(typeof targetGrade === "number" ? { targetGrade } : {}),
});

/**
 * The preferences a course keeps after another is renamed to its name: its own values, with the
 * renamed course's only where it has none. `existing` is undefined when no course has the name.
 */
export const mergeCoursePreferences = (
  existing: DocumentData | undefined,
  renamed: DocumentData,
): Partial<CoursePreferences> => ({
  ...validPreferences(renamed),
  ...validPreferences(existing ?? {}),
});
