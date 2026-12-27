/**
 * What an outline or a message would change in one course: its assessments paired with the saved
 * ones, what differs in each pair, and what the student's ticks add up to. Nothing here writes.
 */

import { nameKey, newAssessments } from "../lib/upload/alreadyThere";
import { hasNoDate, storedDueTime } from "../lib/upload/moved";
import { cleanDateWording, DEFAULT_DUE_TIME } from "../lib/upload/normalize";
import type { Assessment } from "../types/assessment";
import type { CourseUpdateAnswer, DateShift, FoundAssessment } from "../types/courseUpdate";
import { dateString, parseLocalDateTime } from "./dateUtils";

export const NEW = "new";

/** What the student said: a found assessment's ID to a saved one's, or to NEW. */
export type Links = Readonly<Record<string, string>>;

export interface DateChange {
  from: { dueDate: string | null; dueTime: string };
  to: { dueDate: string; dueTime: string };
  words: string;
  /** Worked out from the saved date, not stated: "pushed back a week". */
  isCounted: boolean;
}

export interface WeightChange {
  from: number;
  to: number;
  words: string;
}

export interface ChangedLine {
  id: string;
  assignmentName: string;
  foundId: string;
  /** The source's name for it, when the names differ. */
  foundName: string | null;
  date?: DateChange;
  weight?: WeightChange;
  /** A new date the source gives in words that aren't one clear day. */
  unclearDate?: string;
}

export interface FoundLine {
  found: FoundAssessment;
  /** New work, or a message's assessment that matches none and isn't said to be new. */
  kind: "new" | "unplaced";
}

export interface GoneLine {
  id: string;
  assignmentName: string;
  hasMark: boolean;
  hasNotes: boolean;
}

export interface UpdateLines {
  changed: ChangedLine[];
  found: FoundLine[];
  gone: GoneLine[];
  /** Saved ones no line speaks for: what a found one can be matched with. */
  unmatched: Assessment[];
  /** The outline wasn't read whole, and some saved ones aren't in what was read. */
  mayMissSome: boolean;
}

/** A third of 10% can come back as 3.3 or 3.33. */
const SAME_WEIGHT_WITHIN = 0.05;

const savedDate = (saved: Assessment): string | null => (hasNoDate(saved) ? null : saved.dueDate);

const exactKey = ({ assignmentName }: { assignmentName: string }): string =>
  nameKey({ courseName: "", assignmentName });

const EXAM_WORDS = new Set(["exam", "test", "examination"]);
const FILLER_WORDS = new Set(["the", "a", "our", "your"]);

/** "Midterm", "Midterm exam" and "the mid-term" are one name; "Test 1" and "Exam 1" are two. */
export function similarKey(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/\([^)]*\)|#/g, " ")
    .split(/:| - /)[0]
    .replace(/(?<=\p{L})-(?=\p{L})/gu, "")
    .split(/\s+/)
    .filter((word) => word && !FILLER_WORDS.has(word));
  const others = words.filter((word) => !EXAM_WORDS.has(word));
  return (others.some((word) => /\p{L}/u.test(word)) ? others : words).join(" ");
}

function groupBy<T>(list: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    const members = groups.get(key);
    if (members) members.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Earlier first, undated last. */
const byDate = (a: string | null, b: string | null): number => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
};

const dayNumber = (dueDate: string): number =>
  Math.round(parseLocalDateTime(dueDate, "12:00").getTime() / 86_400_000);

/** Whether, taken in date order, every one moved by the same number of days. */
function movedTogether(found: readonly FoundAssessment[], saved: readonly Assessment[]): boolean {
  if (found.length < 2 || found.length !== saved.length) return false;
  const dates = saved.map(savedDate);
  if (dates.includes(null) || found.some(({ dueDate }) => dueDate === null)) return false;
  const after = found.map(({ dueDate }) => dayNumber(dueDate!)).sort((a, b) => a - b);
  const before = dates.map((date) => dayNumber(date!)).sort((a, b) => a - b);
  const days = after[0] - before[0];
  return days !== 0 && after.every((day, index) => day - before[index] === days);
}

/** Which saved assessment each found one is, by the found one's ID. */
function pair(
  saved: readonly Assessment[],
  { source, found }: CourseUpdateAnswer,
  links: Links,
): Map<string, Assessment> {
  const pairs = new Map<string, Assessment>();
  const taken = new Set<Assessment>();
  const join = (item: FoundAssessment, match: Assessment) => {
    pairs.set(item.id, match);
    taken.add(match);
  };
  const openFound = () => found.filter((item) => !pairs.has(item.id) && links[item.id] !== NEW);
  const openSaved = () => saved.filter((assessment) => !taken.has(assessment));

  for (const item of found) {
    const match = saved.find((assessment) => assessment.id === links[item.id]);
    if (match && !taken.has(match)) join(item, match);
  }

  const sameName = groupBy(openSaved(), exactKey);
  for (const [key, items] of groupBy(openFound(), exactKey)) {
    const matches = sameName.get(key);
    if (!matches) continue;
    if (items.length === 1 && matches.length === 1) {
      join(items[0], matches[0]);
      continue;
    }
    // "The quiz moves to Friday" doesn't say which quiz
    if (source === "message") continue;

    let restFound = [...items];
    let restSaved = [...matches];
    // A series that all moved by one interval keeps its order. Matching on the date first would
    // read a weekly quiz moved by a week as one quiz that jumped to the end.
    if (!movedTogether(restFound, restSaved)) {
      restFound = restFound.filter((item) => {
        const index = restSaved.findIndex((assessment) => savedDate(assessment) === item.dueDate);
        if (index === -1) return true;
        join(item, restSaved[index]);
        restSaved.splice(index, 1);
        return false;
      });
    }
    if (restFound.length !== restSaved.length) continue;
    restFound.sort((a, b) => byDate(a.dueDate, b.dueDate));
    restSaved = restSaved.sort((a, b) => byDate(savedDate(a), savedDate(b)));
    restFound.forEach((item, index) => join(item, restSaved[index]));
  }

  const similarSaved = groupBy(openSaved(), (assessment) => similarKey(assessment.assignmentName));
  const similarFound = groupBy(openFound(), (item) => similarKey(item.assignmentName));
  for (const [key, items] of similarFound) {
    const matches = similarSaved.get(key);
    // Work announced as new is only an existing one under the very same name
    if (key && items.length === 1 && matches?.length === 1 && !items[0].isNew) {
      join(items[0], matches[0]);
    }
  }
  return pairs;
}

const WEEK = 7;

/** The day a distance from `dueDate` lands on. */
function shifted(dueDate: string, shift: DateShift): string {
  const date = parseLocalDateTime(dueDate, "12:00");
  let days: number;
  if ("days" in shift) {
    days = shift.days;
  } else {
    const ahead = (shift.weekday - date.getDay() + WEEK) % WEEK;
    days = shift.direction === "later" ? ahead || WEEK : ahead - WEEK;
  }
  date.setDate(date.getDate() + days);
  return dateString(date);
}

function dateDifference(
  item: FoundAssessment,
  saved: Assessment,
  source: CourseUpdateAnswer["source"],
): Pick<ChangedLine, "date" | "unclearDate"> {
  const from = { dueDate: savedDate(saved), dueTime: storedDueTime(saved.dueTime) };
  const isMessage = source === "message";
  const counted = !item.dueDate && item.shift && from.dueDate;
  const isTimeOnly = isMessage && !item.shift && !item.dateAsWritten && item.dueTime !== null;
  const dueDate = counted
    ? shifted(from.dueDate!, item.shift!)
    : (item.dueDate ?? (isTimeOnly ? from.dueDate : null));

  if (!dueDate) {
    return isMessage && item.dateAsWritten ? { unclearDate: item.dateAsWritten } : {};
  }
  const to = { dueDate, dueTime: item.dueTime ?? from.dueTime };
  if (from.dueDate === to.dueDate && from.dueTime === to.dueTime) return {};
  return { date: { from, to, words: item.words.date, isCounted: Boolean(counted) } };
}

function weightDifference(item: FoundAssessment, saved: Assessment): WeightChange | undefined {
  if (item.weight === null || Math.abs(item.weight - saved.weight) <= SAME_WEIGHT_WITHIN) return;
  return { from: saved.weight, to: item.weight, words: item.words.weight };
}

/**
 * A new item of a best-of group joins the group the student has, which may carry another label
 * (one made in the app is a random ID) or be gone.
 */
function withSavedGroup(
  item: FoundAssessment,
  found: readonly FoundAssessment[],
  pairs: ReadonlyMap<string, Assessment>,
): FoundAssessment {
  const label = item.bestOf?.group;
  if (!label) return item;
  const members = found.flatMap((other) =>
    other.bestOf?.group === label ? (pairs.get(other.id) ?? []) : [],
  );
  if (members.length === 0) return item;
  const group = members.find((member) => member.bestOf)?.bestOf;
  const joined = { ...item };
  if (group) joined.bestOf = { group: group.group, count: group.count };
  else delete joined.bestOf;
  return joined;
}

/** `saved` is the open course's assessments as they were when the answer arrived. */
export function updateLines(
  saved: readonly Assessment[],
  answer: CourseUpdateAnswer,
  links: Links,
): UpdateLines {
  const { source, found, isWhole } = answer;
  const pairs = pair(saved, answer, links);
  const changed: ChangedLine[] = [];
  /** By line ID: the date a changed line is ordered by. */
  const sortDates = new Map<string, string | null>();
  const unpaired: FoundLine[] = [];

  for (const item of found) {
    const match = pairs.get(item.id);
    if (!match) {
      const isUnplaced = source === "message" && !item.isNew && links[item.id] !== NEW;
      unpaired.push({
        found: source === "outline" ? withSavedGroup(item, found, pairs) : item,
        kind: isUnplaced ? "unplaced" : "new",
      });
      continue;
    }
    const dates = dateDifference(item, match, source);
    const weight = weightDifference(item, match);
    // One the student matched stays even with nothing to show, so it can be taken back
    if (!dates.date && !dates.unclearDate && !weight && links[item.id] !== match.id) continue;
    changed.push({
      id: match.id!,
      assignmentName: match.assignmentName,
      foundId: item.id,
      foundName: exactKey(item) === exactKey(match) ? null : item.assignmentName,
      ...dates,
      ...(weight ? { weight } : {}),
    });
    sortDates.set(match.id!, dates.date?.to.dueDate ?? savedDate(match));
  }

  changed.sort(
    (a, b) =>
      byDate(sortDates.get(a.id)!, sortDates.get(b.id)!) ||
      a.assignmentName.localeCompare(b.assignmentName),
  );
  unpaired.sort(
    (a, b) =>
      byDate(a.found.dueDate, b.found.dueDate) ||
      a.found.assignmentName.localeCompare(b.found.assignmentName),
  );

  const paired = new Set(pairs.values());
  const unmatched = saved.filter((assessment) => !paired.has(assessment));
  // A read that found little of the course is a wrong or partial one, whatever it says of itself
  const canTellGone = source === "outline" && isWhole && paired.size * 2 >= saved.length;
  const gone = canTellGone
    ? [...unmatched]
        .sort((a, b) => byDate(savedDate(a), savedDate(b)))
        .map((assessment) => ({
          id: assessment.id!,
          assignmentName: assessment.assignmentName,
          hasMark: typeof assessment.mark === "number",
          hasNotes: Boolean(assessment.notes),
        }))
    : [];

  return {
    changed,
    found: unpaired,
    gone,
    unmatched,
    mayMissSome: source === "outline" && !canTellGone && unmatched.length > 0 && paired.size > 0,
  };
}

export const tickKey = (id: string, what: "date" | "weight" | "add" | "remove"): string =>
  `${id}:${what}`;

/** The keys ticked before the student touches anything. */
export function defaultTicks(lines: UpdateLines, answer: CourseUpdateAnswer): Set<string> {
  const ticks = new Set<string>();
  if (answer.otherCourse !== null) return ticks;
  for (const { id, date, weight } of lines.changed) {
    if (date?.words) ticks.add(tickKey(id, "date"));
    if (weight?.words) ticks.add(tickKey(id, "weight"));
  }
  for (const { found, kind } of lines.found) {
    if (kind !== "new") continue;
    // An outline's new one may be a saved one under another name, and adding it would leave two
    const isSure =
      answer.source === "message" ||
      (Boolean(found.words.date || found.words.weight) && lines.unmatched.length === 0);
    if (isSure) ticks.add(tickKey(found.id, "add"));
  }
  return ticks;
}

/** What is ticked now: the student's own choices over the defaults, for the lines there are. */
export function currentTicks(
  lines: UpdateLines,
  answer: CourseUpdateAnswer,
  choices: Readonly<Record<string, boolean>>,
): Set<string> {
  const defaults = defaultTicks(lines, answer);
  const offered = [
    ...lines.changed.flatMap(({ id, date, weight }) => [
      ...(date ? [tickKey(id, "date")] : []),
      ...(weight ? [tickKey(id, "weight")] : []),
    ]),
    ...lines.found.flatMap(({ found, kind }) => (kind === "new" ? [tickKey(found.id, "add")] : [])),
    ...lines.gone.map(({ id }) => tickKey(id, "remove")),
  ];
  return new Set(offered.filter((key) => choices[key] ?? defaults.has(key)));
}

export interface AddedAssessment {
  courseName: string;
  assignmentName: string;
  dueDate: string;
  dueTime: string;
  weight: number;
  status: "Not started";
  isBonus?: true;
  bestOf?: { group: string; count: number };
  needsReview?: true;
  dateAsWritten?: string;
}

export interface PlannedEdit {
  id: string;
  assignmentName: string;
  date?: DateChange;
  weight?: WeightChange;
}

export interface UpdatePlan {
  edits: PlannedEdit[];
  adds: { id: string; data: AddedAssessment }[];
  removes: Assessment[];
}

export function updatePlan(
  lines: UpdateLines,
  ticks: ReadonlySet<string>,
  { courseName, today, saved }: { courseName: string; today: string; saved: readonly Assessment[] },
): UpdatePlan {
  const edits = lines.changed.flatMap(({ id, assignmentName, date, weight }): PlannedEdit[] => {
    const takesDate = date && ticks.has(tickKey(id, "date"));
    const takesWeight = weight && ticks.has(tickKey(id, "weight"));
    if (!takesDate && !takesWeight) return [];
    return [
      { id, assignmentName, ...(takesDate ? { date } : {}), ...(takesWeight ? { weight } : {}) },
    ];
  });

  const adds = lines.found.flatMap(({ found, kind }) => {
    if (kind !== "new" || !ticks.has(tickKey(found.id, "add"))) return [];
    const data: AddedAssessment = {
      courseName,
      assignmentName: found.assignmentName,
      dueDate: found.dueDate ?? today,
      dueTime: found.dueTime ?? DEFAULT_DUE_TIME,
      weight: found.weight ?? 0,
      status: "Not started",
      ...(found.isBonus ? { isBonus: true } : {}),
      ...(found.bestOf && !found.isBonus ? { bestOf: found.bestOf } : {}),
      ...(found.dueDate
        ? {}
        : { needsReview: true, dateAsWritten: cleanDateWording(found.dateAsWritten) }),
    };
    return [{ id: found.id, data }];
  });

  const removed = new Set(
    lines.gone.filter(({ id }) => ticks.has(tickKey(id, "remove"))).map(({ id }) => id),
  );
  return { edits, adds, removes: saved.filter(({ id }) => removed.has(id!)) };
}

/**
 * The additions nothing else has made since the review: an ordinary upload may have saved the same
 * one meanwhile. One already there under its own ID is an earlier try of this update, and stays in.
 */
export function addsStillNew(
  adds: UpdatePlan["adds"],
  live: readonly Assessment[],
  reviewed: readonly Assessment[],
): { adds: UpdatePlan["adds"]; left: string[] } {
  const known = new Set([...reviewed.map(({ id }) => id), ...adds.map(({ id }) => id)]);
  const arrived = live.filter(({ id }) => !known.has(id));
  const fresh = new Set(
    newAssessments(
      adds.map(({ data }) => data),
      arrived,
    ),
  );
  return {
    adds: adds.filter(({ data }) => fresh.has(data)),
    left: adds.filter(({ data }) => !fresh.has(data)).map(({ data }) => data.assignmentName),
  };
}
