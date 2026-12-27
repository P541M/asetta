import type { ExtractionResult, MovesAnswer, MovedAssessment, UnreadFile } from "../types/upload";
import { MAX_TOTAL_UPLOAD_BYTES } from "./upload/constants";
import { movedAssessments, type SavedOutline } from "./upload/moved";
import type { UploadAnswer, UploadOutcome, UploadStop } from "./uploadClient";

/** The files of each request, in order: as many as fit under what one request may carry. */
export function uploadBatches<F extends { size: number }>(files: readonly F[]): F[][] {
  const batches: F[][] = [];
  let bytes = 0;
  for (const file of files) {
    const last = batches.at(-1);
    if (last && bytes + file.size <= MAX_TOTAL_UPLOAD_BYTES) {
      last.push(file);
      bytes += file.size;
    } else {
      batches.push([file]);
      bytes = file.size;
    }
  }
  return batches;
}

/** The files of the request under way, counted from 1, and how many are being sent in all. */
export interface UploadProgress {
  from: number;
  to: number;
  total: number;
}

export const progressText = ({ from, to, total }: UploadProgress): string => {
  if (from === 1 && to === total) return "Processing your files...";
  return from === to
    ? `Reading file ${from} of ${total}...`
    : `Reading files ${from} to ${to} of ${total}...`;
};

/** What an upload's requests have added so far. */
export interface UploadedSoFar {
  result: ExtractionResult;
  unreadFiles: UnreadFile[];
  outlines: SavedOutline[];
  /** Copies the student already answered about, so a later request doesn't ask again. */
  answeredCopies: string[];
}

type CourseCounts = NonNullable<ExtractionResult["courseBreakdown"]>;

const joinedCourses = (before: CourseCounts, next: CourseCounts): CourseCounts => {
  const counts = new Map<string, number>();
  for (const { courseName, assessmentCount } of [...before, ...next]) {
    counts.set(courseName, (counts.get(courseName) ?? 0) + assessmentCount);
  }
  return Array.from(counts, ([courseName, assessmentCount]) => ({ courseName, assessmentCount }));
};

/** The upload's result with one more request's answer in it. */
export function addAnswer(before: UploadedSoFar | null, answer: UploadAnswer): UploadedSoFar {
  const { result, unreadFiles = [], outlines = [] } = answer;
  if (!before) return { result, unreadFiles, outlines, answeredCopies: [] };

  const earlier = before.result;
  const allOutlines = [...before.outlines, ...outlines];
  const answeredCopies = [
    ...before.answeredCopies,
    ...(earlier.movesAnswer ? (earlier.moves ?? []).map(({ copy }) => copy.id) : []),
  ];
  // Checked over the whole upload: one request takes what an earlier one added for the student's own
  const toAsk = movedAssessments(allOutlines).filter(
    ({ copy }) => !answeredCopies.includes(copy.id),
  );
  const moved: { moves?: MovedAssessment[]; movesAnswer?: MovesAnswer } =
    earlier.movesAnswer && toAsk.length === 0
      ? { moves: earlier.moves, movesAnswer: earlier.movesAnswer }
      : { moves: toAsk };

  return {
    result: {
      processedFiles: earlier.processedFiles + result.processedFiles,
      totalAssessments: earlier.totalAssessments + result.totalAssessments,
      alreadyThere: (earlier.alreadyThere ?? 0) + (result.alreadyThere ?? 0),
      datesToCheck: (earlier.datesToCheck ?? 0) + (result.datesToCheck ?? 0),
      processingTime: (earlier.processingTime ?? 0) + (result.processingTime ?? 0),
      courseBreakdown: joinedCourses(earlier.courseBreakdown ?? [], result.courseBreakdown ?? []),
      ...moved,
    },
    unreadFiles: [...before.unreadFiles, ...unreadFiles],
    outlines: allOutlines,
    answeredCopies,
  };
}

/**
 * Sends the files one request after another, because Gemini's limit per minute is shared by every
 * student, and stops at the first request that fails. `send` must not reject.
 */
export async function sendFiles<F extends { size: number }>(
  files: readonly F[],
  before: UploadedSoFar | null,
  {
    send,
    onProgress,
  }: {
    send: (batch: F[], filesLeft: number) => Promise<UploadOutcome>;
    onProgress: (progress: UploadProgress) => void;
  },
): Promise<{ stop: UploadStop | null; added: UploadedSoFar | null; left: F[] }> {
  let added = before;
  let sent = 0;
  for (const batch of uploadBatches(files)) {
    onProgress({ from: sent + 1, to: sent + batch.length, total: files.length });
    const outcome = await send(batch, files.length - sent);
    if (outcome.status !== "success") {
      // The whole failed request is left: its files are all or nothing for the student
      const left = files.slice(sent);
      return {
        stop: outcome,
        added: added && { ...added, result: { ...added.result, filesLeft: left.length } },
        left,
      };
    }
    added = addAnswer(added, outcome);
    sent += batch.length;
  }
  return { stop: null, added, left: [] };
}
