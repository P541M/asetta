export interface UploadFormProps {
  semesterId: string;
}

export type UploadStatus =
  "idle" | "uploading" | "success" | "error" | "rate_limited" | "daily_quota_exceeded";

export interface ExtractionResult {
  processedFiles: number;
  /** Assessments added. */
  totalAssessments: number;
  /** Assessments found that the semester already had, so they weren't added again. */
  alreadyThere?: number;
  /** The added assessments, by course. */
  courseBreakdown?: Array<{
    courseName: string;
    assessmentCount: number;
  }>;
  processingTime?: number;
  /** Files that couldn't be read, and so added nothing. */
  failedFiles?: number;
}
