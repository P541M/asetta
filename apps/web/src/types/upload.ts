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
}
