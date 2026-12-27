/**
 * One Gemini call for an outline or a message, and its reply turned into what was found. Nothing
 * here saves, and nothing here is given the student's assessments.
 */

import type { CourseUpdateAnswer, DateShift, FoundAssessment } from "../../types/courseUpdate";
import { courseKey } from "../../utils/courseSuggestions";
import { computeTotalWeight } from "../../utils/gradeCalculations";
import { assessmentFromDoc } from "../../utils/semesterAssessments";
import { dueDateFor, findJsonArray, readRows, type ReadRow } from "./aiResponse";
import { MAX_FOUND } from "./constants";
import { courseCode, isOtherCourse } from "./courseName";
import { askGemini, MAX_TEXT_LENGTH } from "./gemini";
import {
  cleanDateWording,
  cleanText,
  DEFAULT_DUE_TIME,
  detectDateOrder,
  detectShortDateOrder,
  MAX_ASSESSMENT_NAME_LENGTH,
  normalizeExtractedAssessment,
  parseDueDate,
  parseDueTime,
  parseWeight,
} from "./normalize";
import { extractionPrompt } from "./prompt";
import { wordsFrom } from "./sourceWords";
import {
  MESSAGE_INSTRUCTION,
  MESSAGE_SCHEMA,
  messagePrompt,
  OUTLINE_UPDATE_INSTRUCTION,
  OUTLINE_UPDATE_SCHEMA,
} from "./updatePrompt";

/** Weights that add up to less mean part of the outline is missing. 3 x 3.33 is 9.99. */
const WHOLE_WEIGHT = 98;
/** A message is short: more rows than this are not changes it names. */
const MAX_MESSAGE_ROWS = 50;

const joined = (pages: readonly (string | null)[]): string =>
  pages.map((page) => page ?? "").join("\n\n");

const sameCourse = (a: string, b: string): boolean => {
  const code = courseCode(a.toUpperCase());
  return courseKey(a) === courseKey(b) || (code !== null && code === courseCode(b.toUpperCase()));
};

export function outlineAnswer(
  reply: string,
  pages: readonly (string | null)[],
  courseName: string,
  localDate: string,
  newId: () => string,
): CourseUpdateAnswer {
  const all = joined(pages);
  const text = all.slice(0, MAX_TEXT_LENGTH);
  const read = readRows(reply, text, localDate);
  // A row without a name of its own can't be compared with anything
  const named = read.rows.filter(({ raw }) =>
    cleanText(raw.assignmentName, MAX_ASSESSMENT_NAME_LENGTH),
  );
  const skipped = read.skipped + read.rows.length - named.length;

  const courses = new Map<string, ReadRow[]>();
  for (const row of named) {
    const key = courseKey(row.assessment.courseName);
    courses.set(key, [...(courses.get(key) ?? []), row]);
  }
  const names = [...courses.values()].map((rows) => rows[0].assessment.courseName);

  let kept = named;
  let otherCourse: string | null = null;
  let leftOut: string[] = [];
  if (courses.size === 1) {
    if (isOtherCourse(courseName, names[0])) otherCourse = names[0];
  } else if (courses.size > 1) {
    kept = named.filter(({ assessment }) => sameCourse(courseName, assessment.courseName));
    leftOut = names.filter((name) => !sameCourse(courseName, name));
  }

  const words = wordsFrom(text);
  const found = kept.slice(0, MAX_FOUND).map(({ raw, assessment }): FoundAssessment => ({
    id: newId(),
    assignmentName: assessment.assignmentName,
    dueDate: assessment.needsReview ? null : assessment.dueDate,
    // The prompt writes 23:59 when the outline gives no time, and 0 when it gives no weight
    dueTime: assessment.dueTime === DEFAULT_DUE_TIME ? null : assessment.dueTime,
    shift: null,
    weight: assessment.weight || null,
    dateAsWritten: assessment.dateAsWritten ?? "",
    ...(assessment.isBonus ? { isBonus: true } : {}),
    ...(assessment.bestOf ? { bestOf: assessment.bestOf } : {}),
    isNew: false,
    words: { date: words(raw.dateSource), weight: words(raw.weightSource) },
  }));

  const totalWeight = computeTotalWeight(
    kept.map(({ assessment }, i) => assessmentFromDoc(String(i), assessment)),
  );
  const isWhole =
    pages.every((page) => page !== null) &&
    all.length <= MAX_TEXT_LENGTH &&
    skipped === 0 &&
    kept.length <= MAX_FOUND &&
    courses.size === 1 &&
    otherCourse === null &&
    totalWeight >= WHOLE_WEIGHT;

  return { source: "outline", found, isWhole, otherCourse, leftOut };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function parseShift(raw: unknown): DateShift | null {
  if (typeof raw !== "string") return null;
  const days = raw.trim().match(/^([+-]?\d{1,3})$/);
  if (days) return Number(days[1]) === 0 ? null : { days: Number(days[1]) };
  const weekday = raw
    .trim()
    .toLowerCase()
    .match(/^(later|earlier) ([a-z]+)$/);
  if (!weekday || !WEEKDAYS.includes(weekday[2])) return null;
  return {
    weekday: WEEKDAYS.indexOf(weekday[2]),
    direction: weekday[1] === "later" ? "later" : "earlier",
  };
}

export function messageAnswer(
  reply: string,
  text: string,
  localDate: string,
  newId: () => string,
): CourseUpdateAnswer {
  const rows = findJsonArray(reply)
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .slice(0, MAX_MESSAGE_ROWS);
  const order = detectDateOrder(text) ?? detectShortDateOrder(rows.map((row) => row.dateAsWritten));
  const words = wordsFrom(text);

  const found = rows.flatMap((row): FoundAssessment[] => {
    const source = words(row.source);
    // Nothing the message doesn't say in its own words is suggested
    if (!source) return [];
    const { assignmentName, isBonus } = normalizeExtractedAssessment(
      { assignmentName: row.assignmentName },
      { fallbackCourseName: "", fallbackAssignmentName: "", localDate },
    );
    if (!assignmentName) return [];

    const written =
      typeof row.dateAsWritten === "string" ? cleanDateWording(row.dateAsWritten) : "";
    // "Tomorrow" and "Friday" depend on the day the message was sent, which nobody said
    const dueDate = /\d/.test(written) ? parseDueDate(dueDateFor(row, order), order) : null;
    const shift = dueDate ? null : parseShift(row.dateShift);
    const dueTime = parseDueTime(row.dueTime);
    const weight =
      typeof row.weight === "string" && /\d/.test(row.weight) ? parseWeight(row.weight) : null;
    const isNew = row.isNew === true;
    if (!isNew && !dueDate && !shift && !dueTime && weight === null && !written) return [];

    return [
      {
        id: newId(),
        assignmentName,
        dueDate,
        dueTime,
        shift,
        weight,
        dateAsWritten: dueDate ? "" : written,
        ...(isBonus ? { isBonus } : {}),
        isNew,
        words: { date: source, weight: source },
      },
    ];
  });

  // A course code in a message isn't compared: "ROZH 104" is a room and looks like one
  return { source: "message", found, isWhole: false, otherCourse: null, leftOut: [] };
}

export async function readOutline(
  pages: readonly (string | null)[],
  courseName: string,
  localDate: string,
  newId: () => string,
): Promise<CourseUpdateAnswer> {
  const reply = await askGemini({
    contents: extractionPrompt(joined(pages).slice(0, MAX_TEXT_LENGTH), localDate),
    systemInstruction: OUTLINE_UPDATE_INSTRUCTION,
    responseSchema: OUTLINE_UPDATE_SCHEMA,
  });
  return outlineAnswer(reply, pages, courseName, localDate, newId);
}

export async function readMessage(
  text: string,
  localDate: string,
  newId: () => string,
): Promise<CourseUpdateAnswer> {
  const reply = await askGemini({
    contents: messagePrompt(text, localDate),
    systemInstruction: MESSAGE_INSTRUCTION,
    responseSchema: MESSAGE_SCHEMA,
  });
  return messageAnswer(reply, text, localDate, newId);
}
