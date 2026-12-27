import type { CourseUpdateAnswer, FoundAssessment } from "@/types/courseUpdate";

/** A found assessment as an outline gives it; each test overrides what it is about. */
export const makeFound = (overrides: Partial<FoundAssessment> = {}): FoundAssessment => ({
  id: "f1",
  assignmentName: "Assignment 1",
  dueDate: null,
  dueTime: null,
  shift: null,
  weight: null,
  dateAsWritten: "",
  isNew: false,
  words: { date: "the date", weight: "the weight" },
  ...overrides,
});

export const makeAnswer = (overrides: Partial<CourseUpdateAnswer> = {}): CourseUpdateAnswer => ({
  source: "outline",
  found: [],
  isWhole: false,
  otherCourse: null,
  leftOut: [],
  ...overrides,
});
