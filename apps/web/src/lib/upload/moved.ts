import type { DocumentData } from "firebase/firestore";
import type { ExtractionResult, MovedAssessment, MovesAnswer } from "../../types/upload";
import { courseKey } from "../../utils/courseSuggestions";
import { dueText, inSchoolZone } from "../../utils/dueMoment";
import { countOf } from "../../utils/text";
import { nameKey, type Comparable } from "./alreadyThere";
import {
  DEFAULT_DUE_TIME,
  parseDueDate,
  parseDueTime,
  type ExtractedAssessment,
} from "./normalize";

/** A saved assessment as the upload reads it. Stored fields may hold anything. */
export interface SemesterAssessment extends Comparable {
  id: string;
  dueTime?: unknown;
}

/** What saving one outline read, found and added. */
export interface SavedOutline {
  semester: SemesterAssessment[];
  found: ExtractedAssessment[];
  added: { id: string; assessment: ExtractedAssessment }[];
}

export const storedDueTime = (dueTime: unknown): string =>
  parseDueTime(dueTime) ?? DEFAULT_DUE_TIME;

/** Whether the app shows it as having no due date: a flagged doc's stored day is a placeholder. */
export const hasNoDate = ({
  needsReview,
  dueDate,
}: Pick<Comparable, "needsReview" | "dueDate">): boolean => Boolean(needsReview) || !dueDate;

const hadNoDate = (move: MovedAssessment): boolean => move.from.dueDate === null;

/**
 * Added assessments that match a single saved assessment of the same name, which is on another date
 * or has none yet, when the upload itself has no repeated names or conflicting dates for that
 * assessment.
 */
export function movedAssessments(outlines: readonly SavedOutline[]): MovedAssessment[] {
  const own = new Set<string>();
  for (const outline of outlines) {
    for (const { id } of outline.added) own.add(id);
  }

  const before = new Map<string, SemesterAssessment>();
  for (const outline of outlines) {
    for (const doc of outline.semester) {
      if (!own.has(doc.id) && !before.has(doc.id)) before.set(doc.id, doc);
    }
  }

  const savedByName = new Map<string, SemesterAssessment[]>();
  for (const doc of before.values()) {
    const key = nameKey(doc);
    const list = savedByName.get(key);
    if (list) list.push(doc);
    else savedByName.set(key, [doc]);
  }

  const repeatedInOutline = new Set<string>();
  const foundDates = new Map<string, Set<string | null>>();
  for (const outline of outlines) {
    const seenInOutline = new Set<string>();
    for (const item of outline.found) {
      const key = nameKey(item);
      if (seenInOutline.has(key)) repeatedInOutline.add(key);
      else seenInOutline.add(key);

      const date = item.needsReview ? null : item.dueDate;
      const dates = foundDates.get(key);
      if (dates) dates.add(date);
      else foundDates.set(key, new Set([date]));
    }
  }

  const seenMoved = new Set<string>();
  const moves: MovedAssessment[] = [];
  for (const outline of outlines) {
    for (const { id: copyId, assessment } of outline.added) {
      if (assessment.needsReview) continue;
      const key = nameKey(assessment);
      if (seenMoved.has(key) || repeatedInOutline.has(key)) continue;

      const savedMatches = savedByName.get(key);
      if (!savedMatches || savedMatches.length !== 1) continue;

      const saved = savedMatches[0];
      const fromDate = hasNoDate(saved) ? null : saved.dueDate;
      if (fromDate !== null) {
        if (typeof fromDate !== "string" || parseDueDate(fromDate) !== fromDate) continue;
        if (fromDate === assessment.dueDate) continue;
      }

      // An outline that still gives no date agrees with a saved one that has none
      const isDisputed = [...(foundDates.get(key) ?? [])].some(
        (date) => date !== assessment.dueDate && !(date === null && fromDate === null),
      );
      if (isDisputed) continue;

      const fromTime = storedDueTime(saved.dueTime);
      // 23:59 in an outline can mean no time was given, so keep the saved time
      const toTime = assessment.dueTime === DEFAULT_DUE_TIME ? fromTime : assessment.dueTime;

      seenMoved.add(key);
      moves.push({
        id: saved.id,
        courseName: typeof saved.courseName === "string" ? saved.courseName : assessment.courseName,
        assignmentName:
          typeof saved.assignmentName === "string"
            ? saved.assignmentName
            : assessment.assignmentName,
        from: { dueDate: fromDate, dueTime: fromTime },
        to: { dueDate: assessment.dueDate, dueTime: toTime },
        copy: { id: copyId, weight: assessment.weight },
      });
    }
  }

  return moves.sort(
    (a, b) =>
      a.to.dueDate.localeCompare(b.to.dueDate) || a.assignmentName.localeCompare(b.assignmentName),
  );
}

/**
 * What `movedAssessments` reads of an outline, small enough to send to the browser: of the
 * semester, only the assessments whose name the outline has.
 */
export function moveCheckData(outline: SavedOutline): SavedOutline {
  const names = new Set(outline.found.map(nameKey));
  return { ...outline, semester: outline.semester.filter((doc) => names.has(nameKey(doc))) };
}

const isTouchedCopy = (move: MovedAssessment, copy: DocumentData): boolean => {
  // The grade calculator saves mark, weight and status without updatedAt, so check each field
  if (copy.updatedAt != null) return true;
  if (copy.mark != null) return true;
  if (copy.notes) return true;
  if (copy.status !== "Not started") return true;
  if (copy.dueDate !== move.to.dueDate) return true;
  if (copy.weight !== move.copy.weight) return true;
  return false;
};

/** What the move transaction should do for one pair, given both live docs. */
export function moveStep(
  move: MovedAssessment,
  saved: DocumentData | undefined,
  copy: DocumentData | undefined,
): "write" | "done" | "changed" {
  if (!saved) return "changed";
  const isUndated = hasNoDate(saved);
  // A placeholder can fall on the outline's date, so only a real date counts as moved
  if (!copy && !isUndated && saved.dueDate === move.to.dueDate) return "done";
  const isAsAsked = hadNoDate(move) ? isUndated : !isUndated && saved.dueDate === move.from.dueDate;
  if (!isAsAsked || storedDueTime(saved.dueTime) !== move.from.dueTime) return "changed";
  if (copy && isTouchedCopy(move, copy)) return "changed";
  return "write";
}

/** Updates the upload result's counts and course breakdown after the student answers about moves. */
export function answeredResult(
  result: ExtractionResult,
  movedIds: ReadonlySet<string> | "kept",
): ExtractionResult {
  if (movedIds === "kept") {
    return { ...result, movesAnswer: "kept" };
  }

  const moves = result.moves ?? [];
  const moved: MovedAssessment[] = [];
  const notMoved: MovedAssessment[] = [];
  for (const move of moves) {
    if (movedIds.has(move.id)) moved.push(move);
    else notMoved.push(move);
  }

  if (moved.length === 0) {
    return { ...result, movesAnswer: { moved, notMoved } };
  }

  const removedByCourse = new Map<string, number>();
  for (const move of moved) {
    const key = courseKey(move.courseName);
    removedByCourse.set(key, (removedByCourse.get(key) ?? 0) + 1);
  }

  const courseBreakdown = result.courseBreakdown
    ?.map((row) => {
      const key = courseKey(row.courseName);
      const remaining = removedByCourse.get(key) ?? 0;
      if (remaining === 0) return row;
      const drop = Math.min(row.assessmentCount, remaining);
      removedByCourse.set(key, remaining - drop);
      return { ...row, assessmentCount: row.assessmentCount - drop };
    })
    .filter((row) => row.assessmentCount > 0);

  return {
    ...result,
    totalAssessments: Math.max(0, result.totalAssessments - moved.length),
    alreadyThere: (result.alreadyThere ?? 0) + moved.length,
    ...(courseBreakdown !== undefined ? { courseBreakdown } : {}),
    movesAnswer: { moved, notMoved },
  };
}

/** Whether the student answered and at least one assessment moved. */
export const didMove = (result: ExtractionResult): boolean =>
  typeof result.movesAnswer === "object" && result.movesAnswer.moved.length > 0;

export interface MovesQuestion {
  question: string;
  explanation: string;
  yes: string;
  saving: string;
  no: string;
}

/** What the student is asked about the assessments an upload found on another date. */
export function movesQuestion(moves: readonly MovedAssessment[]): MovesQuestion {
  const one = moves.length === 1;
  const count = countOf(moves.length, "assessment");

  if (moves.some(hadNoDate)) {
    return {
      question: one
        ? `Use the outline's date for ${moves[0].assignmentName}?`
        : `Use the outline's dates for these ${count}?`,
      explanation: one
        ? "It's in your assessments twice for now. Using the date leaves one. Its mark, notes, status and weight stay as they are."
        : "They're in your assessments twice for now. Using the dates leaves one of each. Marks, notes, statuses and weights stay as they are.",
      yes: one ? "Use this date" : "Use these dates",
      saving: "Saving...",
      no: "Keep both",
    };
  }

  return {
    question: one ? `Did ${moves[0].assignmentName} move?` : `Did these ${count} move?`,
    explanation: one
      ? "It's on both dates for now. Moving it leaves one, on the outline's date. Its mark, notes, status and weight stay as they are."
      : "They're on both dates for now. Moving them leaves one of each, on the outline's date. Marks, notes, statuses and weights stay as they are.",
    yes: one ? "Move it" : `Move all ${moves.length}`,
    saving: "Moving...",
    no: "Keep both dates",
  };
}

/** What the student is told after answering about moved assessments. */
export function movesAnswerText(
  answer: MovesAnswer,
  moves: readonly MovedAssessment[],
  now: Date,
  schoolTimeZone: string | null = null,
): string {
  if (answer === "kept") {
    if (moves.some(hadNoDate)) {
      return moves.length === 1
        ? `${moves[0].assignmentName} stays in your assessments twice, with and without a date.`
        : `All ${moves.length} stay in your assessments twice.`;
    }
    return moves.length === 1
      ? `${moves[0].assignmentName} stays on both dates.`
      : `All ${moves.length} stay on both dates.`;
  }

  const parts: string[] = [];
  if (answer.moved.length === 1) {
    const one = answer.moved[0];
    const due = dueText(inSchoolZone(one.to, schoolTimeZone), false, now);
    parts.push(`${one.assignmentName} is now due ${due}.`);
  } else if (answer.moved.length > 1) {
    const count = countOf(answer.moved.length, "assessment");
    parts.push(
      answer.moved.some(hadNoDate)
        ? `${count} are now on the outline's dates.`
        : `${count} moved to the outline's dates.`,
    );
  }

  const isUndated = answer.notMoved.some(hadNoDate);
  if (answer.notMoved.length === 1) {
    const failed = isUndated ? "didn't get the outline's date" : "wasn't moved";
    parts.push(
      `${answer.notMoved[0].assignmentName} ${failed}, because it was changed or deleted after the upload. Check it in your assessments.`,
    );
  } else if (answer.notMoved.length > 1) {
    const failed = isUndated ? "didn't get the outline's dates" : "weren't moved";
    const names = answer.notMoved.map((move) => move.assignmentName).join(", ");
    parts.push(
      `These ${failed}, because they were changed or deleted after the upload: ${names}. Check them in your assessments.`,
    );
  }

  return parts.join(" ");
}
