import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeAssessment } from "@/test/assessments";
import type { Assessment } from "@/types/assessment";
import { createSaveQueue, SAVE_DELAY_MS } from "../hooks/assessmentSaveQueue";
import {
  calculateRequiredGrade,
  computeCurrentGrade,
  computeTotalWeight,
  currentGradeView,
  type GradeEdit,
  requiredGradeView,
} from "./gradeCalculations";
import { parseFractionInput } from "./numberInput";
import {
  isUnmarked,
  markInput,
  NO_TRIALS,
  openTrials,
  type TrialMarks,
  withTrialMarks,
} from "./trialMarks";

describe("try-marks example", () => {
  it("projects 72.5% current and 91.3% needed when trying 65 on a 30% midterm", () => {
    const course = [
      makeAssessment({ id: "assignments", status: "Submitted", mark: 80, weight: 30 }),
      makeAssessment({ id: "midterm", status: "Not started", mark: null, weight: 30 }),
      makeAssessment({ id: "final", status: "Not started", mark: null, weight: 40 }),
    ];
    const target = 80;
    const totalWeight = computeTotalWeight(course);

    expect(calculateRequiredGrade(course, target, totalWeight)).toBeCloseTo(80);

    const entered = markInput(course, "midterm", "65", course[1], NO_TRIALS);
    expect(entered).toEqual({ trials: { midterm: 65 } });
    const shown = withTrialMarks(course, entered && "trials" in entered ? entered.trials : {});

    const current = computeCurrentGrade(shown);
    const needed = calculateRequiredGrade(shown, target, computeTotalWeight(shown));
    expect(current).toBeCloseTo(72.5);
    expect(needed).toBeCloseTo(91.25);
    expect(currentGradeView(current!).text).toBe("72.5");
    expect(requiredGradeView(needed!)).toEqual({
      kind: "needed",
      text: "91.3",
      reachable: true,
    });
  });
});

describe("isUnmarked", () => {
  it("is true for null or undefined mark, whatever the status", () => {
    expect(isUnmarked(makeAssessment({ mark: null, status: "Not started" }))).toBe(true);
    expect(isUnmarked(makeAssessment({ mark: undefined, status: "Submitted" }))).toBe(true);
    expect(isUnmarked(makeAssessment({ mark: null, status: "Missed" }))).toBe(true);
    expect(isUnmarked(makeAssessment({ mark: 0, status: "Submitted" }))).toBe(false);
    expect(isUnmarked(makeAssessment({ mark: 85, status: "Not started" }))).toBe(false);
  });
});

describe("openTrials", () => {
  const unmarked = makeAssessment({ id: "a1", mark: null, status: "Not started" });
  const otherUnmarked = makeAssessment({ id: "a2", mark: undefined, status: "In progress" });

  it("returns the same object identity when nothing drops", () => {
    const trials: TrialMarks = { a1: 75, a2: 80 };
    expect(openTrials(trials, [unmarked, otherUnmarked])).toBe(trials);
    expect(openTrials(NO_TRIALS, [unmarked])).toBe(NO_TRIALS);
  });

  it("drops a trial whose assessment received a real mark, including 0", () => {
    const trials: TrialMarks = { a1: 75, a2: 80 };
    expect(openTrials(trials, [makeAssessment({ id: "a1", mark: 60 }), otherUnmarked])).toEqual({
      a2: 80,
    });
    expect(openTrials({ a1: 75 }, [makeAssessment({ id: "a1", mark: 0 })])).toEqual(NO_TRIALS);
  });

  it("drops trials for assessments that are gone or belong to another course's list", () => {
    const trials: TrialMarks = { a1: 75, a2: 80 };
    const otherCourse = [makeAssessment({ id: "b1", courseName: "MATH 101", mark: null })];
    expect(openTrials(trials, [unmarked])).toEqual({ a1: 75 });
    expect(openTrials(trials, otherCourse)).toEqual(NO_TRIALS);
  });

  it("does not bring back a dropped trial if the real mark is cleared later", () => {
    const afterRealMark = openTrials({ a1: 75 }, [makeAssessment({ id: "a1", mark: 82 })]);
    expect(afterRealMark).toEqual(NO_TRIALS);
    expect(openTrials(afterRealMark, [unmarked])).toEqual(NO_TRIALS);
  });
});

describe("withTrialMarks", () => {
  it("returns the same array identity when there are no trials", () => {
    const list = [makeAssessment({ id: "a1", mark: null })];
    expect(withTrialMarks(list, NO_TRIALS)).toBe(list);
  });

  it("never changes a marked assessment even when a trial names it", () => {
    const marked = makeAssessment({ id: "a1", mark: 80, status: "Submitted" });
    const unmarked = makeAssessment({ id: "a2", mark: null, status: "Not started" });
    const shown = withTrialMarks([marked, unmarked], { a1: 50, a2: 70 });
    expect(shown[0]).toBe(marked);
    expect(shown[1]).toMatchObject({ id: "a2", mark: 70, status: "Submitted" });
  });

  it("does not mutate its input assessments", () => {
    const list = [
      makeAssessment({ id: "a1", mark: null, status: "Not started", weight: 50 }),
      makeAssessment({ id: "a2", mark: null, status: "In progress", weight: 50 }),
    ];
    const shown = withTrialMarks(list, { a1: 90 });
    expect(shown[0]).toMatchObject({ mark: 90, status: "Submitted" });
    expect(list[0]).toMatchObject({ mark: null, status: "Not started" });
    expect(list[1]).toBe(shown[1]);
  });

  it("works on Missed without a mark, bonus, and best-of rows", () => {
    const missedRow = makeAssessment({ id: "m1", status: "Missed", mark: null, weight: 20 });
    const bonusRow = makeAssessment({
      id: "b1",
      status: "Not started",
      mark: null,
      weight: 5,
      isBonus: true,
    });
    const bestOfRow = makeAssessment({
      id: "q1",
      status: "Not started",
      mark: null,
      weight: 25,
      bestOf: { group: "quiz", count: 1, of: 2 },
    });
    const bestOfRow2 = makeAssessment({
      id: "q2",
      status: "Submitted",
      mark: 60,
      weight: 25,
      bestOf: { group: "quiz", count: 1, of: 2 },
    });

    const shown = withTrialMarks([missedRow, bonusRow, bestOfRow, bestOfRow2], {
      m1: 50,
      b1: 100,
      q1: 90,
    });

    expect(shown[0]).toMatchObject({ status: "Missed", mark: 50 });
    expect(shown[1]).toMatchObject({ status: "Submitted", mark: 100, isBonus: true });
    expect(shown[2]).toMatchObject({ status: "Submitted", mark: 90 });
    // Regular: m1 50% of 20 = 10; best-of: q1 90% of 25 = 22.5 (replaces q2); graded weight 45.
    // Weighted average = (32.5 / 45) * 100 = 72.222..., plus 5 bonus points = 77.222...
    expect(computeCurrentGrade(shown)).toBeCloseTo((32.5 / 45) * 100 + 5);
  });
});

describe("markInput", () => {
  const row = makeAssessment({ id: "a1", mark: null, weight: 30, status: "Not started" });

  it.each(["85", "12,5", "85%", "120", "-5", "", "-", "abc", "17/20", ".5"])(
    "tries the exact same mark that save mode saves for %j and never returns save",
    (raw) => {
      const saved = markInput([row], "a1", raw, row, null);
      const tried = markInput([row], "a1", raw, row, NO_TRIALS);

      if (saved === null) {
        expect(tried).toBeNull();
        return;
      }
      expect("save" in saved).toBe(true);
      expect(tried).not.toBeNull();
      expect("save" in tried!).toBe(false);
      expect("trials" in tried!).toBe(true);

      const expectedMark = "save" in saved ? saved.save.mark : null;
      const triedMark = "trials" in tried! ? (tried.trials.a1 ?? null) : null;
      expect(triedMark).toBe(expectedMark);
    },
  );

  it("typing a fraction key by key and committing ends at 85", () => {
    let trials: TrialMarks = NO_TRIALS;
    const before = row;
    for (const raw of ["1", "17", "17/", "17/2", "17/20"]) {
      const shown = withTrialMarks([row], trials);
      const result = markInput(shown, "a1", raw, before, trials);
      if (result && "trials" in result) trials = result.trials;
    }
    expect(trials).toEqual(NO_TRIALS);

    const parsed = parseFractionInput("17/20");
    expect(parsed).toBe(85);
    const shown = withTrialMarks([row], trials);
    const committed = markInput(shown, "a1", String(parsed), before, trials);
    expect(committed).toEqual({ trials: { a1: 85 } });
  });

  it("reverts non-numeric text to the trial the field had when entered", () => {
    let trials: TrialMarks = { a1: 65 };
    const before = withTrialMarks([row], trials)[0];
    for (const raw of ["", "8", "8x"]) {
      const shown = withTrialMarks([row], trials);
      const result = markInput(shown, "a1", raw, before, trials);
      if (result && "trials" in result) trials = result.trials;
    }
    expect(trials).toEqual({ a1: 65 });
  });

  it("clearing removes the trial", () => {
    const trials: TrialMarks = { a1: 65 };
    const shown = withTrialMarks([row], trials);
    expect(markInput(shown, "a1", "", shown[0], trials)).toEqual({ trials: NO_TRIALS });
  });
});

describe("trying marks never writes to the save queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps a queued real mark saving while trials are typed and dropped", async () => {
    const writes: Array<{ id: string; fields: Partial<GradeEdit> }> = [];
    const queue = createSaveQueue<Partial<GradeEdit>>(() => {});
    const assessments: Assessment[] = [
      makeAssessment({ id: "a1", status: "Not started", mark: null, weight: 30 }),
      makeAssessment({ id: "a2", status: "Not started", mark: null, weight: 30 }),
      makeAssessment({ id: "a3", status: "Not started", mark: null, weight: 40 }),
    ];

    let isTrying = false;
    let trials: TrialMarks = NO_TRIALS;

    const handleMark = (id: string, raw: string, before: Assessment) => {
      const shown = withTrialMarks(assessments, isTrying ? trials : NO_TRIALS);
      const result = markInput(shown, id, raw, before, isTrying ? trials : null);
      if (!result) return;
      if ("save" in result) {
        queue.add(id, result.save, async (fields) => {
          writes.push({ id, fields: { ...fields } });
        });
      } else {
        trials = result.trials;
      }
    };

    // Real mark typed just before starting try-marks mode
    handleMark("a1", "80", assessments[0]);
    vi.advanceTimersByTime(300);

    // Enter try-marks mode, type trials on a2 and a3, then leave mode
    isTrying = true;
    handleMark("a2", "65", assessments[1]);
    handleMark("a3", "92", assessments[2]);
    expect(trials).toEqual({ a2: 65, a3: 92 });

    // Original assessments are untouched
    expect(assessments.map((a) => a.status)).toEqual(["Not started", "Not started", "Not started"]);
    expect(assessments.map((a) => a.mark)).toEqual([null, null, null]);

    // Leave mode, dropping trials
    isTrying = false;
    trials = NO_TRIALS;

    // Advance past debounce: only the real mark for a1 is written once
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await Promise.resolve();

    expect(writes).toEqual([{ id: "a1", fields: { mark: 80, weight: 30, status: "Submitted" } }]);
  });
});

describe("a live mark beats a trial", () => {
  it("drops the trial and uses the live mark when it arrives", () => {
    const initial = [
      makeAssessment({ id: "a1", status: "Submitted", mark: 80, weight: 50 }),
      makeAssessment({ id: "a2", status: "Not started", mark: null, weight: 50 }),
    ];
    const trials: TrialMarks = { a2: 60 };
    expect(computeCurrentGrade(withTrialMarks(initial, trials))).toBeCloseTo(70);

    const live = [
      initial[0],
      makeAssessment({ id: "a2", status: "Submitted", mark: 90, weight: 50 }),
    ];
    const nextTrials = openTrials(trials, live);
    expect(nextTrials).toEqual(NO_TRIALS);
    expect(computeCurrentGrade(withTrialMarks(live, nextTrials))).toBeCloseTo(85);
  });
});
