import { bestOfGroups, sharedCount } from "../../utils/bestOf";
import { extractCourseName } from "./courseName";
import {
  DateOrder,
  ExtractedAssessment,
  RawExtractedAssessment,
  UNKNOWN_COURSE,
  detectDateOrder,
  detectShortDateOrder,
  isSwappableDate,
  isSwappedReading,
  labelOrDay,
  namesWeekOnly,
  normalizeExtractedAssessment,
  parseDueDate,
} from "./normalize";

/**
 * The JSON array in Gemini's reply. The reply is asked to be bare JSON, but may still come wrapped
 * in a Markdown fence or in prose, and the prose may hold brackets of its own ("[1] item"), so
 * each "[" is tried in turn against the last "]".
 */
const tryParse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

export const findJsonArray = (aiContent: string): unknown[] => {
  const text = aiContent.replace(/```(?:json)?/gi, "").trim();
  const whole = tryParse(text);
  if (Array.isArray(whole)) return whole;

  const end = text.lastIndexOf("]");
  for (let start = text.indexOf("["); start !== -1 && start < end;) {
    const parsed = tryParse(text.slice(start, end + 1));
    if (Array.isArray(parsed)) return parsed;
    start = text.indexOf("[", start + 1);
  }
  throw new Error(
    whole === undefined ? "Failed to parse AI response as JSON" : "AI response is not an array",
  );
};

/**
 * The due date to store for one row, with the server's reading of `dateAsWritten` (the outline's
 * own wording) as the last word over Gemini's conversion. A full date there is read the server's
 * way, in the document's order. The date is blanked, so it is flagged for review, when the wording
 * names a whole week, its day and month could swap, its day could be a label's number, or Gemini
 * read it against the document's order. Anything else ("Oct 3", "Week 5", "TBA") keeps Gemini's
 * date, which can apply the year and the outline's schedule.
 */
export const dueDateFor = (
  { dateAsWritten, dueDate }: RawExtractedAssessment,
  order?: DateOrder,
) => {
  if (namesWeekOnly(dateAsWritten)) return "";
  const written = parseDueDate(dateAsWritten, order);
  if (written) return written;
  const unclear =
    isSwappableDate(dateAsWritten, order) ||
    isSwappedReading(dateAsWritten, dueDate, order) ||
    labelOrDay(dateAsWritten);
  return unclear ? "" : dueDate;
};

export interface ReadRow {
  raw: Record<string, unknown>;
  assessment: ExtractedAssessment;
}

/**
 * Each usable row with what Gemini wrote for it, and how many rows were no use. Throws when the
 * reply holds no JSON array.
 */
export function readRows(
  aiContent: string,
  extractedText: string,
  localDate: string,
): { rows: ReadRow[]; skipped: number } {
  const fallbackCourseName = extractCourseName(extractedText) ?? UNKNOWN_COURSE;
  const parsed = findJsonArray(aiContent) as (RawExtractedAssessment | null)[];
  const dateOrder =
    detectDateOrder(extractedText) ?? detectShortDateOrder(parsed.map((row) => row?.dateAsWritten));
  const rows: ReadRow[] = [];
  parsed.forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    rows.push({
      raw: row as Record<string, unknown>,
      assessment: normalizeExtractedAssessment(
        { ...row, dueDate: dueDateFor(row, dateOrder) },
        {
          fallbackCourseName,
          fallbackAssignmentName: `Assessment ${index + 1}`,
          localDate,
          dateOrder,
        },
      ),
    });
  });
  for (const members of bestOfGroups(rows.map(({ assessment }) => assessment))) {
    const count = sharedCount(members.map((member) => member.bestOf!.count));
    for (const member of members) {
      if (members.length <= count) delete member.bestOf;
      else member.bestOf = { group: member.bestOf!.group, count };
    }
  }
  return { rows, skipped: parsed.length - rows.length };
}

/**
 * Turns Gemini's reply into normalized assessments. Throws when the reply holds no JSON array.
 */
export function parseAiAssessments(
  aiContent: string,
  extractedText: string,
  localDate: string,
): ExtractedAssessment[] {
  return readRows(aiContent, extractedText, localDate).rows.map(({ assessment }) => assessment);
}
