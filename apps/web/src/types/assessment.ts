import type { ReactNode } from "react";
import type { Timestamp } from "firebase/firestore";
import type { TableSettings } from "../components/tables/assessments/useTableSettings";

export type AssessmentStatus = "Not started" | "In progress" | "Submitted" | "Missed";

export interface Assessment {
  id?: string; // Made optional since it may not exist during creation
  courseName: string;
  assignmentName: string;
  dueDate: string;
  dueTime: string;
  weight: number;
  /** Extra credit: it only adds to the grade, and skipping it costs nothing. */
  isBonus?: boolean;
  status: AssessmentStatus;
  notes?: string;
  mark?: number | null;
  /** The date is a placeholder: the upload found no usable one, or the doc has none. */
  needsReview?: boolean;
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
