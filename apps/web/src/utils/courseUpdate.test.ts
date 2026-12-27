import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import { makeAnswer, makeFound } from "@/test/courseUpdate";
import type { Assessment } from "../types/assessment";
import type { CourseUpdateAnswer } from "../types/courseUpdate";
import {
  addsStillNew,
  currentTicks,
  defaultTicks,
  NEW,
  similarKey,
  tickKey,
  updateLines,
  updatePlan,
  type Links,
} from "./courseUpdate";

const saved = (id: string, assignmentName: string, dueDate: string, rest = {}): Assessment =>
  makeAssessment({ id, assignmentName, dueDate, ...rest });

/** What an outline that agrees with a saved one gives. */
const same = (one: Assessment, rest = {}) =>
  makeFound({
    id: `f-${one.id}`,
    assignmentName: one.assignmentName,
    dueDate: one.needsReview ? null : one.dueDate,
    dueTime: one.dueTime === "23:59" ? null : one.dueTime,
    weight: one.weight,
    ...rest,
  });

const lines = (list: Assessment[], answer: CourseUpdateAnswer, links: Links = {}) =>
  updateLines(list, answer, links);

const plan = (list: Assessment[], answer: CourseUpdateAnswer, ticks?: Set<string>) => {
  const read = lines(list, answer);
  return updatePlan(read, ticks ?? defaultTicks(read, answer), {
    courseName: "CIS 3760",
    today: "2026-10-01",
    saved: list,
  });
};

const ten = Array.from({ length: 10 }, (_, i) =>
  saved(`a${i}`, `Assignment ${i}`, `2026-10-${10 + i}`),
);

const quizzes = [5, 12, 19, 26].map((day, i) =>
  saved(`q${i}`, "Quiz", `2026-10-${String(day).padStart(2, "0")}`),
);
const five = [...quizzes, saved("q4", "Quiz", "2026-11-02")];

const pairsOf = (list: Assessment[], answer: CourseUpdateAnswer) =>
  lines(list, answer).changed.map(({ id, date }) => [id, date?.to.dueDate]);

describe("updateLines: what changed", () => {
  it("shows exactly the moved one and the re-weighted one, both ticked", () => {
    const answer = makeAnswer({
      found: ten.map((one, i) =>
        same(one, i === 2 ? { dueDate: "2026-11-02" } : i === 5 ? { weight: 20 } : {}),
      ),
    });
    const read = lines(ten, answer);
    expect(read.changed.map(({ id }) => id).sort()).toEqual(["a2", "a5"]);
    expect(read.found).toEqual([]);
    expect(read.gone).toEqual([]);
    expect(defaultTicks(read, answer)).toEqual(
      new Set([tickKey("a2", "date"), tickKey("a5", "weight")]),
    );
  });

  it("puts a moved and re-weighted one on one line, and plans only the ticked part", () => {
    const one = saved("m", "Midterm", "2026-11-02", { dueTime: "18:00", weight: 15 });
    const answer = makeAnswer({ found: [same(one, { dueDate: "2026-11-09", weight: 20 })] });
    expect(lines([one], answer).changed).toHaveLength(1);
    const { edits } = plan([one], answer, new Set([tickKey("m", "weight")]));
    expect(edits).toEqual([
      { id: "m", assignmentName: "Midterm", weight: expect.objectContaining({ to: 20 }) },
    ]);
  });

  it("has no line for the same outline, a rounding difference, or what it leaves out", () => {
    const third = saved("a", "Lab", "2026-10-05", { weight: 3.33, dueTime: "17:00" });
    for (const item of [
      same(third),
      same(third, { weight: 3.3 }),
      same(third, { weight: null }),
      same(third, { dueTime: null }),
    ]) {
      expect(lines([third], makeAnswer({ found: [item] })).changed).toEqual([]);
    }
  });

  it("gives an undated one a date, even the placeholder's day, and says nothing without one", () => {
    const tba = saved("f", "Final exam", "2026-10-01", {
      needsReview: true,
      dateAsWritten: "TBA",
    });
    const dated = makeAnswer({ found: [same(tba, { dueDate: "2026-10-01" })] });
    expect(lines([tba], dated).changed[0].date?.from).toEqual({ dueDate: null, dueTime: "23:59" });
    expect(lines([tba], makeAnswer({ found: [same(tba)] })).changed).toEqual([]);
  });
});

describe("updateLines: repeated names", () => {
  it("shows one line when one quiz of five moved", () => {
    const answer = makeAnswer({
      found: five.map((quiz, i) => same(quiz, i === 2 ? { dueDate: "2026-11-20" } : {})),
    });
    expect(pairsOf(five, answer)).toEqual([["q2", "2026-11-20"]]);
  });

  it("keeps the order when the whole series moved a week", () => {
    const weekly = quizzes;
    const answer = makeAnswer({
      found: ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"].map((dueDate, i) =>
        same(weekly[i], { dueDate }),
      ),
    });
    expect(pairsOf(weekly, answer)).toEqual([
      ["q0", "2026-10-12"],
      ["q1", "2026-10-19"],
      ["q2", "2026-10-26"],
      ["q3", "2026-11-02"],
    ]);
  });

  it("pairs none of the leftovers when their numbers differ", () => {
    const found = quizzes.map((quiz, i) => same(quiz, i === 0 ? { dueDate: "2026-12-01" } : {}));
    const read = lines(five, makeAnswer({ found }));
    expect(read.changed).toEqual([]);
    expect(read.found).toHaveLength(1);
    expect(read.unmatched.map(({ id }) => id)).toEqual(["q0", "q4"]);
  });

  it("leaves a message's quiz for the student to place", () => {
    const answer = makeAnswer({
      source: "message",
      found: [makeFound({ assignmentName: "Quiz", dueDate: "2026-12-04" })],
    });
    expect(lines(five, answer).found).toMatchObject([{ kind: "unplaced" }]);
    expect(lines(five, answer).changed).toEqual([]);
  });
});

describe("updateLines: similar names", () => {
  it.each([
    ["Midterm", "Midterm exam"],
    ["Midterm", "Midterm test"],
    ["Midterm exam", "the mid-term"],
    ["Assignment 2: Linked lists", "Assignment 2"],
    ["Assignment #2 - Trees", "assignment 2"],
  ])("takes %j and %j for one", (a, b) => {
    expect(similarKey(a)).toBe(similarKey(b));
  });

  it.each([
    ["Test 1", "Exam 1"],
    ["Lab 1.1", "Lab 11"],
    ["Final exam", "Final project"],
  ])("keeps %j and %j apart", (a, b) => {
    expect(similarKey(a)).not.toBe(similarKey(b));
  });

  it("matches the one left on each side and says what the source calls it", () => {
    const one = saved("m", "Midterm", "2026-11-02");
    const answer = makeAnswer({
      found: [same(one, { assignmentName: "Midterm test", dueDate: "2026-11-09" })],
    });
    expect(lines([one], answer).changed).toMatchObject([{ id: "m", foundName: "Midterm test" }]);
  });

  it("pairs neither of two found ones that share a key", () => {
    const one = saved("m", "Midterm", "2026-11-02");
    const found = ["Midterm test", "Midterm exam"].map((assignmentName, i) =>
      makeFound({ id: `f${i}`, assignmentName }),
    );
    expect(lines([one], makeAnswer({ found })).unmatched).toHaveLength(1);
  });

  it("never takes announced new work for a saved one with a similar name", () => {
    const one = saved("q", "Quiz", "2026-11-02");
    const found = [makeFound({ assignmentName: "Quiz (bonus)", isNew: true, isBonus: true })];
    const read = lines([one], makeAnswer({ source: "message", found }));
    expect(read.found).toMatchObject([{ kind: "new" }]);
  });
});

describe("updateLines: the student's links", () => {
  const midterm = saved("m", "Midterm", "2026-11-02");
  const answer = makeAnswer({
    found: [makeFound({ id: "f", assignmentName: "In-class test", dueDate: "2026-11-09" })],
  });

  it("matches what the student says is the same", () => {
    expect(lines([midterm], answer, { f: "m" }).changed).toMatchObject([
      { id: "m", foundName: "In-class test" },
    ]);
  });

  it("takes a similar match back with NEW", () => {
    const similar = makeAnswer({
      found: [makeFound({ id: "f", assignmentName: "Midterm exam" })],
    });
    const read = lines([midterm], similar, { f: NEW });
    expect(read.changed).toEqual([]);
    expect(read.found).toMatchObject([{ kind: "new" }]);
  });

  it("ignores a link to an assessment that isn't there", () => {
    expect(lines([midterm], answer, { f: "gone" }).found).toHaveLength(1);
  });

  it("keeps a linked line with nothing different", () => {
    const equal = makeAnswer({
      found: [same(midterm, { id: "f", assignmentName: "In-class test" })],
    });
    const read = lines([midterm], equal, { f: "m" });
    expect(read.changed).toHaveLength(1);
    expect(read.changed[0].date).toBeUndefined();
  });

  it("keeps the student's ticks when lines are matched", () => {
    const other = saved("a", "Assignment 1", "2026-10-05");
    const two = makeAnswer({
      found: [...answer.found, same(other, { dueDate: "2026-10-06" })],
    });
    const choices = { [tickKey("a", "date")]: false };
    const read = lines([midterm, other], two, { f: "m" });
    expect(currentTicks(read, two, choices)).toEqual(new Set([tickKey("m", "date")]));
  });
});

describe("updateLines: a message", () => {
  const read = (rest: Parameters<typeof makeFound>[0], one = saved("m", "Midterm", "2026-10-30")) =>
    lines(
      [one],
      makeAnswer({
        source: "message",
        isWhole: true,
        found: [makeFound({ assignmentName: "Midterm", ...rest })],
      }),
    );
  const to = (rest: Parameters<typeof makeFound>[0], one?: Assessment) =>
    read(rest, one).changed[0].date?.to.dueDate;

  it.each([
    [{ days: 7 }, "2026-03-07", "2026-03-14"],
    [{ days: 7 }, "2026-10-28", "2026-11-04"],
    [{ days: -2 }, "2026-11-01", "2026-10-30"],
    [{ weekday: 5, direction: "later" as const }, "2026-10-30", "2026-11-06"],
    [{ weekday: 1, direction: "earlier" as const }, "2026-10-30", "2026-10-26"],
  ])("counts %j from %s", (shift, from, expected) => {
    expect(to({ shift, dateAsWritten: "later" }, saved("m", "Midterm", from))).toBe(expected);
  });

  it("can't count from a date the student doesn't have", () => {
    const tba = saved("m", "Midterm", "2026-10-01", { needsReview: true });
    const line = read({ shift: { days: 7 }, dateAsWritten: "a week later" }, tba).changed[0];
    expect(line.date).toBeUndefined();
    expect(line.unclearDate).toBe("a week later");
  });

  it("changes only the time when that is all it gives", () => {
    expect(read({ dueTime: "18:00" }).changed[0].date?.to).toEqual({
      dueDate: "2026-10-30",
      dueTime: "18:00",
    });
  });

  it("never guesses an unclear date", () => {
    const line = read({ dateAsWritten: "next Friday", dueTime: "18:00" }).changed[0];
    expect(line.date).toBeUndefined();
    expect(line.unclearDate).toBe("next Friday");
  });

  it("never offers a deletion, even when told the read is whole", () => {
    const other = saved("z", "Essay", "2026-10-05");
    const answer = makeAnswer({ source: "message", isWhole: true, found: [] });
    expect(lines([other], answer).gone).toEqual([]);
  });
});

describe("updateLines: no longer in the outline", () => {
  const list = [
    saved("a", "Assignment 1", "2026-10-05"),
    saved("b", "Assignment 2", "2026-10-12", { mark: 80, notes: "<p>Mine</p>" }),
    saved("c", "Essay", "2026-10-02"),
    saved("d", "Lab", "2026-10-20"),
  ];
  const found = [same(list[0]), same(list[3])];

  it("lists them by date from a whole read, unticked", () => {
    const answer = makeAnswer({ found, isWhole: true });
    const read = lines(list, answer);
    expect(read.gone).toEqual([
      { id: "c", assignmentName: "Essay", hasMark: false, hasNotes: false },
      { id: "b", assignmentName: "Assignment 2", hasMark: true, hasNotes: true },
    ]);
    expect(read.mayMissSome).toBe(false);
    expect(defaultTicks(read, answer).size).toBe(0);
  });

  it("offers none from a partial read, and says some may be missed", () => {
    const read = lines(list, makeAnswer({ found, isWhole: false }));
    expect(read.gone).toEqual([]);
    expect(read.mayMissSome).toBe(true);
  });

  it("offers none when under half of the course was found", () => {
    const read = lines(list, makeAnswer({ found: [found[0]], isWhole: true }));
    expect(read.gone).toEqual([]);
    expect(read.mayMissSome).toBe(true);
  });

  it("says nothing when the outline found none of them", () => {
    const read = lines(list, makeAnswer({ found: [], isWhole: true }));
    expect(read.gone).toEqual([]);
    expect(read.mayMissSome).toBe(false);
  });
});

describe("ticks", () => {
  const one = saved("m", "Midterm", "2026-11-02");
  const moved = same(one, { dueDate: "2026-11-09" });
  const extra = makeFound({ id: "x", assignmentName: "Essay", dueDate: "2026-11-20" });
  const ticksOf = (list: Assessment[], answer: CourseUpdateAnswer) =>
    defaultTicks(lines(list, answer), answer);

  it("leaves a change without the source's words unticked", () => {
    const answer = makeAnswer({ found: [{ ...moved, words: { date: "", weight: "" } }] });
    expect(ticksOf([one], answer).size).toBe(0);
  });

  it("ticks nothing for another course's outline", () => {
    expect(ticksOf([one], makeAnswer({ found: [moved], otherCourse: "ECON 1050" })).size).toBe(0);
  });

  it("ticks an outline's new one only when none of the saved are unmatched", () => {
    expect(ticksOf([one], makeAnswer({ found: [same(one), extra] }))).toEqual(
      new Set([tickKey("x", "add")]),
    );
    expect(ticksOf([one], makeAnswer({ found: [extra] })).size).toBe(0);
  });

  it("ticks a message's new one", () => {
    const answer = makeAnswer({ source: "message", found: [{ ...extra, isNew: true }] });
    expect(ticksOf([one], answer)).toEqual(new Set([tickKey("x", "add")]));
  });
});

describe("updatePlan", () => {
  const item = (id: string, assignmentName: string, rest = {}) =>
    makeFound({
      id,
      assignmentName,
      dueDate: "2026-11-20",
      weight: 5,
      bestOf: { group: "quizzes", count: 2 },
      ...rest,
    });
  const addedGroup = (list: Assessment[]) => {
    const answer = makeAnswer({
      found: [
        ...list.map((one) => same(one, { bestOf: { group: "quizzes", count: 2 } })),
        item("n", "Quiz 9"),
      ],
    });
    return plan(list, answer).adds[0].data.bestOf;
  };

  it("joins a new one to the group the student has", () => {
    const grouped = saved("g", "Quiz 1", "2026-10-05", {
      bestOf: { group: "random-id", count: 3, of: 1 },
    });
    expect(addedGroup([grouped])).toEqual({ group: "random-id", count: 3 });
  });

  it("drops the group when the student's ones have none, and keeps it when all are new", () => {
    expect(addedGroup([saved("g", "Quiz 1", "2026-10-05")])).toBeUndefined();
    expect(addedGroup([])).toEqual({ group: "quizzes", count: 2 });
  });

  it("flags an undated new one with its wording, under the page's course name", () => {
    const answer = makeAnswer({
      found: [item("n", "Essay", { dueDate: null, dateAsWritten: "TBA", bestOf: undefined })],
    });
    const [{ data }] = plan([], answer).adds;
    expect(data).toStrictEqual({
      courseName: "CIS 3760",
      assignmentName: "Essay",
      dueDate: "2026-10-01",
      dueTime: "23:59",
      weight: 5,
      status: "Not started",
      needsReview: true,
      dateAsWritten: "TBA",
    });
  });

  it("removes only the ticked ones", () => {
    const list = [saved("a", "Lab", "2026-10-05"), saved("b", "Essay", "2026-10-06")];
    const answer = makeAnswer({ found: [same(list[0])], isWhole: true });
    expect(plan(list, answer).removes).toEqual([]);
    expect(plan(list, answer, new Set([tickKey("b", "remove")])).removes).toEqual([list[1]]);
  });
});

describe("addsStillNew", () => {
  const answer = makeAnswer({
    source: "message",
    found: [makeFound({ id: "n", assignmentName: "Essay", dueDate: "2026-11-20", isNew: true })],
  });
  const { adds } = plan([], answer);
  const essay = saved("other", "Essay", "2026-11-20");

  it("drops one that was saved meanwhile", () => {
    expect(addsStillNew(adds, [essay], [])).toEqual({ adds: [], left: ["Essay"] });
  });

  it("keeps one an earlier try of the same update saved, and one seen at the review", () => {
    expect(addsStillNew(adds, [{ ...essay, id: "n" }], []).adds).toEqual(adds);
    expect(addsStillNew(adds, [essay], [essay]).adds).toEqual(adds);
  });
});
