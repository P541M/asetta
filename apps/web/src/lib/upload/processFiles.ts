import fs from "fs";
import type { UnreadReason } from "../../types/upload";
import { mapWithConcurrency } from "../../utils/async";
import { FILES_AT_ONCE } from "./constants";
import { assessmentsFromText } from "./extract";
import { GeminiError } from "./gemini";
import type { ExtractedAssessment } from "./normalize";
import { hasWords, pdfText } from "./pdfText";

export interface ProcessedFiles<F> {
  processedFiles: number;
  /** The files that added nothing, in upload order. */
  unread: { file: F; reason: UnreadReason }[];
  /** Files Gemini worked on, whatever came of it: the ones the day's count keeps. */
  countedFiles: number;
  /** Files Gemini refused for its own daily quota. */
  quotaFiles: number;
  /** Files Gemini was too busy for, or refused for its rate limit. */
  rateLimitedFiles: number;
  /** Files Gemini couldn't be asked about, took too long on, or gave an unreadable answer for. */
  unansweredFiles: number;
  /** Assessments the semester already had, so they weren't saved again. */
  alreadyThere: number;
  /** In upload order, whichever file finished first: the success modal lists courses in it. */
  saved: ExtractedAssessment[];
}

type FileOutcome =
  | { status: "saved"; assessments: ExtractedAssessment[]; alreadyThere: number }
  | { status: "no_text" | "damaged" | "unsaved" | "failed" | GeminiError["reason"] };

interface Options<F> {
  uid: string;
  localDate: string;
  /** Saves the ones the semester doesn't have yet, and gives them back. */
  save: (file: F, assessments: ExtractedAssessment[]) => Promise<ExtractedAssessment[]>;
}

/** Never rejects: `mapWithConcurrency` starts no more files after a rejection. */
async function processFile<F extends { filepath: string }>(
  file: F,
  { uid, localDate, save }: Options<F>,
): Promise<FileOutcome> {
  let text: string;
  try {
    text = await pdfText(fs.readFileSync(file.filepath));
  } catch (error) {
    console.error("Upload: could not parse a PDF", { uid, error });
    return { status: "damaged" };
  }
  if (!hasWords(text)) return { status: "no_text" };

  let assessments: ExtractedAssessment[];
  try {
    assessments = await assessmentsFromText(text, localDate);
  } catch (error) {
    if (error instanceof GeminiError) return { status: error.reason };
    console.error("Upload: could not process a file", { uid, error });
    return { status: "failed" };
  }

  try {
    const saved = await save(file, assessments);
    return {
      status: "saved",
      assessments: saved,
      alreadyThere: assessments.length - saved.length,
    };
  } catch (error) {
    console.error("Upload: could not process a file", { uid, error });
    return { status: "unsaved" };
  }
}

/**
 * Reads each PDF, extracts its assessments and saves them, a few files at a time. One file's
 * failure never stops the others.
 */
export async function processFiles<F extends { filepath: string }>(
  files: readonly F[],
  options: Options<F>,
): Promise<ProcessedFiles<F>> {
  const outcomes = await mapWithConcurrency(files, FILES_AT_ONCE, (file) =>
    processFile(file, options),
  );
  const count = (...statuses: FileOutcome["status"][]) =>
    outcomes.filter(({ status }) => statuses.includes(status)).length;
  return {
    processedFiles: count("saved"),
    unread: outcomes.flatMap(({ status }, i) => {
      if (status === "saved") return [];
      const ownFault = status === "no_text" || status === "damaged";
      return [{ file: files[i], reason: ownFault ? status : ("try_again" as const) }];
    }),
    countedFiles: count("saved", "unsaved", "failed"),
    quotaFiles: count("DAILY_QUOTA_EXCEEDED"),
    rateLimitedFiles: count("RATE_LIMITED"),
    unansweredFiles: count("UNAVAILABLE", "failed"),
    alreadyThere: outcomes.reduce(
      (sum, outcome) => sum + (outcome.status === "saved" ? outcome.alreadyThere : 0),
      0,
    ),
    saved: outcomes.flatMap((outcome) => (outcome.status === "saved" ? outcome.assessments : [])),
  };
}
