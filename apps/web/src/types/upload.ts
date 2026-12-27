export interface UploadFormProps {
  semesterId: string;
  courseColors: Record<string, string>;
}

export type UploadStatus =
  "idle" | "uploading" | "success" | "error" | "rate_limited" | "daily_quota_exceeded";

/**
 * Why a file added nothing: its pages hold no text, it couldn't be opened, reading or saving it
 * failed on our side, or it wasn't a PDF and was never sent.
 */
export type UnreadReason = "no_text" | "damaged" | "try_again" | "not_pdf";

export interface UnreadFile {
  name: string;
  reason: UnreadReason;
}

interface DueAt {
  dueDate: string;
  /** Padded 24-hour HH:MM. */
  dueTime: string;
}

/**
 * An assessment the semester already had, which an upload found on another date, or found a date
 * for when the saved one had none.
 */
export interface MovedAssessment {
  /** The one the semester already had. A yes changes its date and nothing else the student sees. */
  id: string;
  courseName: string;
  assignmentName: string;
  /** `dueDate` is null when the saved one had no date yet (its stored day is a placeholder). */
  from: { dueDate: string | null; dueTime: string };
  to: DueAt;
  /** What the upload added on the outline's date. A yes deletes it. */
  copy: { id: string; weight: number };
}

/** What the student answered: both stay, or what the yes did. */
export type MovesAnswer = "kept" | { moved: MovedAssessment[]; notMoved: MovedAssessment[] };

export interface ExtractionResult {
  processedFiles: number;
  /** Assessments added. */
  totalAssessments: number;
  /** Assessments found that the semester already had, so they weren't added again. */
  alreadyThere?: number;
  /** Added assessments the outline gave no clear date for. */
  datesToCheck?: number;
  /** The added assessments, by course. */
  courseBreakdown?: Array<{
    courseName: string;
    assessmentCount: number;
  }>;
  processingTime?: number;
  /** Assessments found on a date the saved one doesn't have. Each is saved twice until the student answers. */
  moves?: MovedAssessment[];
  /** Set in the browser once the student has answered about `moves`. */
  movesAnswer?: MovesAnswer;
  /** Set in the browser when the upload stopped part way: how many of its files weren't added. */
  filesLeft?: number;
}
