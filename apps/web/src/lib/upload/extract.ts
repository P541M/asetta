import type { ExtractionResult } from "../../types/upload";
import { extractCourseName } from "./courseName";
import { extractAssessmentsWithAI } from "./gemini";
import { ExtractedAssessment, UNKNOWN_COURSE, normalizeExtractedAssessment } from "./normalize";

/**
 * A PDF's assessments from its text, as Gemini reads it (`extractAssessmentsWithAI` says what it
 * throws). When Gemini finds none, a single placeholder flagged for review, so the upload isn't
 * silently empty.
 */
export async function assessmentsFromText(
  text: string,
  localDate: string,
): Promise<ExtractedAssessment[]> {
  const assessments = await extractAssessmentsWithAI(text, localDate);
  if (assessments.length > 0) return assessments;
  return [
    normalizeExtractedAssessment(
      {},
      {
        fallbackCourseName: extractCourseName(text) ?? UNKNOWN_COURSE,
        fallbackAssignmentName: "Manual Review Required",
        localDate,
      },
    ),
  ];
}

/** Assessments per course, in the order the courses first appear, for the success modal. */
export function courseBreakdown(
  assessments: Pick<ExtractedAssessment, "courseName">[],
): NonNullable<ExtractionResult["courseBreakdown"]> {
  const counts = new Map<string, number>();
  for (const { courseName } of assessments) {
    counts.set(courseName, (counts.get(courseName) ?? 0) + 1);
  }
  return [...counts].map(([courseName, assessmentCount]) => ({ courseName, assessmentCount }));
}
