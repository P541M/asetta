import type { ReactNode } from "react";
import type { TabType } from "../contexts/TabContext";
import type { AutoSaveStatus } from "../hooks/assessmentSaveQueue";
import { Semester } from "./semester";

export interface SemesterTabsProps {
  semesters: Semester[];
  activeSemester: Semester | null;
  isLoading: boolean;
  /** The list couldn't be read, so an empty one doesn't mean there are none. */
  failed: boolean;
  /** The tab another semester opens on. */
  tab: TabType;
  /** Opens the Semesters dialog, which DashboardLayout holds. */
  onManage: () => void;
  /** Hugging its name in the phone's bar, filling the sidebar, or an icon in its rail. */
  placement?: "bar" | "sidebar" | "rail";
}

export interface CourseStats {
  courseName: string;
  totalAssessments: number;
  pendingAssessments: number;
  completedAssessments: number;
  nextDueDate: string | null;
  nextAssignment: string | null;
  progress: number;
  overdueAssessments: number;
  /** Null until marked work carries some weight. */
  currentGrade: number | null;
}

export interface CoursesOverviewTableProps {
  courses: CourseStats[];
  onSelectCourse: (courseName: string) => void;
  semesterId: string;
  courseColors: Record<string, string>;
  setCourseColor: (courseName: string, color: string) => Promise<void>;
  /** Of the marks and weights typed on a course's page, which can still be saving here. */
  saveStatus: AutoSaveStatus;
  /** Says which of them weren't saved. */
  unsavedNotice: ReactNode;
}
