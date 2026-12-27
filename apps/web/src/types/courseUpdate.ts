import type { BestOf } from "./assessment";

export type UpdateSource = "outline" | "message";

/** A change a message gives only as a distance from the date the student has now. */
export type DateShift =
  | { days: number }
  /** 0 is Sunday, as in `Date.getDay`. */
  | { weekday: number; direction: "later" | "earlier" };

/** One assessment as the outline or message gives it. Nothing here is saved. */
export interface FoundAssessment {
  /** A new doc ID, used if the student adds this one, so a second try can't add it twice. */
  id: string;
  assignmentName: string;
  /** Null when the source doesn't give one clear day. */
  dueDate: string | null;
  /** Null when the source gives no time. An outline's 23:59 counts as none. */
  dueTime: string | null;
  shift: DateShift | null;
  /** Null when the source gives no weight. */
  weight: number | null;
  /** The date as written, when it isn't one clear day; "" when there is none. */
  dateAsWritten: string;
  isBonus?: true;
  bestOf?: Pick<BestOf, "group" | "count">;
  /** The message says this is new work. Always false for an outline. */
  isNew: boolean;
  /** The source's own words for each; "" when they couldn't be found in it. */
  words: { date: string; weight: string };
}

export interface CourseUpdateAnswer {
  source: UpdateSource;
  found: FoundAssessment[];
  /** Whether what isn't in `found` can be taken as not in the outline. Always false for a message. */
  isWhole: boolean;
  /** The outline's course, when it looks like another one than the student opened. */
  otherCourse: string | null;
  /** Other courses in the same outline, left out of `found`. */
  leftOut: string[];
}
