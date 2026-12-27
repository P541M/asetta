import type { ReactNode } from "react";
import type { Timestamp } from "firebase/firestore";
import type { TableSettings } from "../components/tables/assessments/useTableSettings";

export type AssessmentStatus = "Not started" | "In progress" | "Submitted" | "Missed";

export interface BestOf {
  group: string;
  count: number;
  /** How many assessments are in the group. Counted from the live list, never stored. */
  of: number;
}

export interface Assessment {
  id?: string; // Made optional since it may not exist during creation
  courseName: string;
  assignmentName: string;
  dueDate: string;
  dueTime: string;
  weight: number;
  /** Extra credit: it only adds to the grade, and skipping it costs nothing. */
  isBonus?: boolean;
  /** Best-of group: only the highest marks in the group count toward the grade. */
  bestOf?: BestOf;
  status: AssessmentStatus;
  notes?: string;
  mark?: number | null;
  /** The date is a placeholder: the upload found no usable one, or the doc has none. */
  needsReview?: boolean;
  /**
   * The outline's own words for a due date that needs checking: non-empty when it wrote something,
   * "" when it gave no date, and missing on assessments uploaded before it was kept.
   */
  dateAsWritten?: string;
  /** The moment it is due, when the account names the school's time zone. Made on read, never stored. */
  dueAt?: Date;
  createdAt?: Date | Timestamp;
  updatedAt?: Date | Timestamp;
}

export interface AssessmentsTableProps {
  assessments: Assessment[];
  semesterId: string;
  /** The semester's course names. */
  courses: string[];
  /** One line under the title. */
  summary?: ReactNode;
  courseColors: Record<string, string>;
  settings: TableSettings;
}
