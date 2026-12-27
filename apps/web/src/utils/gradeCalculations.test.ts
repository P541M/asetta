import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import type { Assessment, AssessmentStatus } from "@/types/assessment";
import {
  applyMarkInput,
  breakdownStatus,
  calculateRequiredGrade,
  changedFields,
  computeBonusWeight,
  computeCurrentGrade,
  computePoints,
  computeTotalWeight,
  countedAssessments,
  currentGradeView,
  earnedPoints,
  formatPercent,
  hasBonusLeft,
  parsePercentInput,
  revertedMark,
  pendingEdits,
  requiredGradeView,
  resolveTargetGrade,
  targetToSave,
  weightEdit,
  weightNote,
  weightText,
  withEdits,
  withMark,
} from "./gradeCalculations";

const submitted = (mark: number | null, weight: number) =>
  makeAssessment({ status: "Submitted", mark, weight });
const missed = (mark: number | null, weight: number) =>
  makeAssessment({ status: "Missed", mark, weight });
const notStarted = (weight: number) => makeAssessment({ status: "Not started", weight });
const bonus = (status: AssessmentStatus, mark: number | null, weight = 5) =>
  makeAssessment({ status, mark, weight, isBonus: true });

describe("computeCurrentGrade", () => {
  it("is null with no assessments", () => {
    expect(computeCurrentGrade([])).toBeNull();
  });

  it("is null until something is completed and marked", () => {
    expect(
      computeCurrentGrade([
        makeAssessment({ status: "In progress", mark: 90 }),
        submitted(null, 20),
        notStarted(30),
      ]),
    ).toBeNull();
  });

  it("is the weighted average of completed, marked assessments", () => {
    expect(computeCurrentGrade([submitted(80, 20), submitted(90, 30)])).toBeCloseTo(86);
  });

  it("ignores a mark on an assessment that isn't completed", () => {
    expect(
      computeCurrentGrade([
        submitted(80, 20),
        makeAssessment({ status: "In progress", mark: 100 }),
      ]),
    ).toBeCloseTo(80);
  });

  it("counts a Missed assessment that has a mark", () => {
    expect(computeCurrentGrade([missed(0, 10), submitted(100, 10)])).toBeCloseTo(50);
  });

  it("counts a Missed assessment with no mark as 0", () => {
    expect(computeCurrentGrade([submitted(90, 50), missed(null, 50)])).toBeCloseTo(45);
  });

  it("is null when every marked assessment weighs 0", () => {
    expect(computeCurrentGrade([submitted(95, 0)])).toBeNull();
  });

  it("leaves a weighted grade unchanged by a mark that weighs 0", () => {
    expect(computeCurrentGrade([submitted(95, 0), submitted(80, 20)])).toBeCloseTo(80);
  });
});

describe("computeTotalWeight", () => {
  it("sums every weight, completed or not", () => {
    expect(computeTotalWeight([submitted(80, 10), notStarted(20.5), notStarted(0)])).toBe(30.5);
  });

  it("is 0 with no assessments", () => {
    expect(computeTotalWeight([])).toBe(0);
  });

  it("rounds a total that lands just over 100 back to 100", () => {
    const assessments = [
      ...Array.from({ length: 9 }, () => notStarted(4.2)),
      notStarted(30),
      notStarted(32.2),
    ];
    expect(computeTotalWeight(assessments)).toBe(100);
  });

  it("rounds a total that lands just under 100 back to 100", () => {
    const assessments = [
      ...Array.from({ length: 12 }, () => notStarted(4.4)),
      notStarted(20),
      notStarted(27.2),
    ];
    expect(computeTotalWeight(assessments)).toBe(100);
  });

  it("keeps a difference of 0.01%", () => {
    expect(computeTotalWeight([notStarted(100.01)])).toBe(100.01);
    expect(computeTotalWeight([notStarted(99.99)])).toBe(99.99);
  });
});

describe("calculateRequiredGrade", () => {
  it("is null when everything is completed and marked", () => {
    expect(calculateRequiredGrade([submitted(80, 50), submitted(90, 50)], 85, 100)).toBeNull();
  });

  it("is the average needed on the remaining weight", () => {
    // 85 target, 32 earned, 60 weight left: 53 / 60
    expect(calculateRequiredGrade([submitted(80, 40), notStarted(60)], 85, 100)).toBeCloseTo(
      88.333,
    );
  });

  it("scales the target to the course's total weight", () => {
    // 80% of 90 is 72; 24 earned; 48 needed on 60
    expect(calculateRequiredGrade([submitted(80, 30), notStarted(60)], 80, 90)).toBeCloseTo(80);
  });

  it("counts a submitted assessment without a mark as still to earn", () => {
    expect(calculateRequiredGrade([submitted(100, 50), submitted(null, 50)], 80, 100)).toBeCloseTo(
      60,
    );
  });

  it("is null when the remaining assessments carry no weight", () => {
    expect(calculateRequiredGrade([submitted(80, 100), notStarted(0)], 85, 100)).toBeNull();
  });

  it("treats a Missed assessment with no mark as completed with 0", () => {
    // 45 earned, 0 from the missed one, 25 weight left: 25 / 25
    expect(
      calculateRequiredGrade([submitted(90, 50), missed(null, 25), notStarted(25)], 70, 100),
    ).toBeCloseTo(100);
  });
});

describe("requiredGradeView", () => {
  it("states the average needed, one decimal", () => {
    expect(requiredGradeView(88.333)).toEqual({ kind: "needed", text: "88.3", reachable: true });
  });

  it("flags an average above 100 as out of reach", () => {
    expect(requiredGradeView(112.5)).toEqual({ kind: "needed", text: "112.5", reachable: false });
  });

  it("reads reach from the shown value (100.04 shows 100.0, which is reachable)", () => {
    expect(requiredGradeView(100.04)).toEqual({ kind: "needed", text: "100.0", reachable: true });
  });

  it("a target already secured (required below 0) doesn't render as a negative percentage", () => {
    expect(requiredGradeView(-12.5)).toEqual({ kind: "secured" });
  });

  it.each([0, 0.04, -0.04])("treats %f (shown as 0.0) as secured", (required) => {
    expect(requiredGradeView(required)).toEqual({ kind: "secured" });
  });
});

describe("withMark", () => {
  it.each(["Not started", "In progress"] as const)(
    "sets the mark and makes %s Submitted",
    (status) => {
      const row = makeAssessment({ status, mark: null });
      expect(withMark(row, 82)).toMatchObject({ mark: 82, status: "Submitted" });
    },
  );

  it.each(["Submitted", "Missed"] as const)("keeps %s when setting a mark", (status) => {
    const row = makeAssessment({ status, mark: null });
    expect(withMark(row, 45)).toMatchObject({ mark: 45, status });
  });

  it.each(["Not started", "In progress", "Submitted", "Missed"] as const)(
    "keeps %s when clearing the mark",
    (status) => {
      const row = makeAssessment({ status, mark: 70 });
      expect(withMark(row, null)).toMatchObject({ mark: null, status });
    },
  );
});

describe("applyMarkInput", () => {
  const course = [
    makeAssessment({ id: "a1", status: "Not started" }),
    makeAssessment({ id: "a2", status: "In progress", mark: null }),
  ];

  it.each(["Not started", "In progress"] as const)(
    "sets the mark and makes the assessment Submitted (was %s)",
    (status) => {
      const [edited] = applyMarkInput([makeAssessment({ id: "a1", status })], "a1", "87.5");
      expect(edited).toMatchObject({ mark: 87.5, status: "Submitted" });
    },
  );

  it.each(["Submitted", "Missed"] as const)(
    "keeps the status (%s) when a mark is entered",
    (status) => {
      const [edited] = applyMarkInput([makeAssessment({ id: "a1", status })], "a1", "40");
      expect(edited).toMatchObject({ mark: 40, status });
    },
  );

  it.each(["Not started", "In progress", "Submitted", "Missed"] as const)(
    "never changes the status (%s) when the mark is cleared",
    (status) => {
      const [edited] = applyMarkInput([makeAssessment({ id: "a1", status, mark: 70 })], "a1", "");
      expect(edited).toMatchObject({ mark: null, status });
    },
  );

  it("a stray mark typed and deleted on a Missed assessment leaves it counting as 0", () => {
    const course = [
      makeAssessment({ id: "a1", status: "Submitted", mark: 90, weight: 50 }),
      makeAssessment({ id: "a2", status: "Missed", mark: null, weight: 50 }),
    ];
    const afterTypo = applyMarkInput(applyMarkInput(course, "a2", "5"), "a2", "");
    expect(afterTypo[1]).toMatchObject({ status: "Missed", mark: null });
    expect(computeCurrentGrade(afterTypo)).toBeCloseTo(45);
  });

  it("clears the mark for an empty field", () => {
    const marked = applyMarkInput(course, "a1", "87.5");
    expect(applyMarkInput(marked, "a1", "")[0].mark).toBeNull();
  });

  it.each([
    ["-5", 0],
    ["12.", 12],
    ["0.5", 0.5],
    ["105", 105],
    ["87,5", 87.5],
  ])("parses %s as %f, floored at 0 and with no cap (bonus marks)", (raw, mark) => {
    expect(applyMarkInput(course, "a1", raw)[0].mark).toBe(mark);
  });

  it.each(["-", ".", "-.", " ", "abc", "17abc", "17/", "17/20", "17/0"])(
    "changes nothing for %j, which isn't a number",
    (raw) => {
      expect(applyMarkInput(course, "a1", raw)).toBe(course);
    },
  );

  it("a stray '-' keeps a saved mark and its status", () => {
    const marked = applyMarkInput(course, "a1", "87.5");
    expect(applyMarkInput(marked, "a1", "-")).toBe(marked);
  });

  it("starting to type .5 never marks the assessment Submitted with 0", () => {
    const afterDot = applyMarkInput(course, "a1", ".");
    expect(afterDot[0]).toMatchObject({ mark: null, status: "Not started" });
    expect(applyMarkInput(afterDot, "a1", ".5")[0]).toMatchObject({
      mark: 0.5,
      status: "Submitted",
    });
  });

  it("leaves the other assessments alone", () => {
    expect(applyMarkInput(course, "a1", "90")[1]).toBe(course[1]);
  });

  it("clearing the only mark clears the current grade", () => {
    const marked = applyMarkInput([notStarted(20)], "a1", "90");
    expect(computeCurrentGrade(marked)).toBeCloseTo(90);
    expect(computeCurrentGrade(applyMarkInput(marked, "a1", ""))).toBeNull();
  });
});

describe("revertedMark", () => {
  /** The row after each text the mark field held in turn, as the grades tab applies them. */
  const typeMark = (before: Assessment, texts: string[]) =>
    texts.reduce((row, raw) => {
      const [marked] = applyMarkInput([row], "a1", raw);
      return marked === row ? { ...row, ...revertedMark(row, before) } : marked;
    }, before);

  const unmarked = makeAssessment({ id: "a1", status: "Not started", mark: null, weight: 20 });
  const marked = makeAssessment({ id: "a1", status: "Missed", mark: 70, weight: 20 });

  it("typing 17/20 leaves no 17 and no Submitted behind on the way", () => {
    expect(typeMark(unmarked, ["1", "17"])).toMatchObject({ mark: 17, status: "Submitted" });
    for (const texts of [
      ["1", "17", "17/"],
      ["1", "17", "17/", "17/2"],
      ["1", "17", "17/", "17/2", "17/20"],
    ]) {
      expect(typeMark(unmarked, texts)).toMatchObject({ mark: null, status: "Not started" });
    }
  });

  it("text that stops being a number brings back the mark the field had", () => {
    expect(typeMark(marked, ["", "8", "8x"])).toMatchObject({ mark: 70, status: "Missed" });
    expect(typeMark(marked, ["", "17", "17/", "17/0"])).toMatchObject({ mark: 70 });
  });

  it("keeps a weight edited since", () => {
    expect(revertedMark({ ...marked, mark: 8, weight: 25 }, marked)).toEqual({
      mark: 70,
      weight: 25,
      status: "Missed",
    });
  });

  it("saves nothing when the mark never changed", () => {
    expect(revertedMark(marked, marked)).toBeNull();
    expect(revertedMark(unmarked, { ...unmarked, mark: undefined })).toBeNull();
  });
});

describe("changedFields", () => {
  const row = makeAssessment({ id: "a1", mark: 80, weight: 20, status: "Submitted" });

  it("returns only the fields that differ from the assessment", () => {
    expect(changedFields(row, { mark: 85, weight: 20, status: "Submitted" })).toEqual({ mark: 85 });
    expect(changedFields(row, { mark: 80, weight: 25, status: "Submitted" })).toEqual({
      weight: 25,
    });
  });

  it("treats a missing mark as null", () => {
    const unmarked = makeAssessment({ id: "a1", mark: undefined, weight: 20, status: "Missed" });
    expect(changedFields(unmarked, { mark: null, weight: 20, status: "Missed" })).toEqual({});
  });

  it("returns an empty object when nothing changed", () => {
    expect(changedFields(row, { mark: 80, weight: 20, status: "Submitted" })).toEqual({});
  });
});

describe("withEdits", () => {
  const live = [
    makeAssessment({ id: "a1", mark: null, weight: 20 }),
    makeAssessment({ id: "a2", mark: 70, weight: 30, status: "Submitted" }),
  ];

  it("shows each unsaved edit over the live assessment", () => {
    const shown = withEdits(live, { a1: { mark: 85, weight: 25, status: "Submitted" } });
    expect(shown[0]).toMatchObject({ id: "a1", mark: 85, weight: 25, status: "Submitted" });
    expect(shown[1]).toBe(live[1]);
  });

  it("lays a partial edit over a row without changing its other fields", () => {
    const shown = withEdits(live, { a2: { mark: 88 } });
    expect(shown[1]).toMatchObject({ id: "a2", mark: 88, weight: 30, status: "Submitted" });
  });

  it("is the live list when nothing is unsaved", () => {
    expect(withEdits(live, {})).toEqual(live);
  });
});

describe("pendingEdits", () => {
  const edit = { mark: 85, weight: 20, status: "Submitted" as const };

  it("keeps an edit the live data doesn't show yet (its save is still debounced)", () => {
    const edits = { a1: edit };
    expect(pendingEdits(edits, [makeAssessment({ id: "a1", mark: null, weight: 20 })])).toBe(edits);
  });

  it("drops an edit once the live data shows it (saved)", () => {
    const live = [makeAssessment({ id: "a1", mark: 85, weight: 20, status: "Submitted" })];
    expect(pendingEdits({ a1: edit }, live)).toEqual({});
  });

  it("drops a mark-only edit the live data shows even when the live weight differs", () => {
    const live = [makeAssessment({ id: "a1", mark: 85, weight: 35, status: "Submitted" })];
    expect(pendingEdits({ a1: { mark: 85 } }, live)).toEqual({});
  });

  it("matches a cleared mark to a doc without one", () => {
    const cleared = { mark: null, weight: 20, status: "Missed" as const };
    const live = [makeAssessment({ id: "a1", mark: undefined, weight: 20, status: "Missed" })];
    expect(pendingEdits({ a1: cleared }, live)).toEqual({});
  });

  it("drops an edit whose assessment is gone (deleted or moved to another course)", () => {
    expect(pendingEdits({ a1: edit }, [])).toEqual({});
  });

  it("keeps the other edits when one is saved", () => {
    const live = [
      makeAssessment({ id: "a1", mark: 85, weight: 20, status: "Submitted" }),
      makeAssessment({ id: "a2", mark: null, weight: 10 }),
    ];
    const other = { mark: 60, weight: 10, status: "Submitted" as const };
    expect(pendingEdits({ a1: edit, a2: other }, live)).toEqual({ a2: other });
  });
});

describe("resolveTargetGrade", () => {
  it("uses the saved target", () => {
    expect(resolveTargetGrade(70)).toBe(70);
  });

  it("falls back to 85 when none is stored", () => {
    expect(resolveTargetGrade(undefined)).toBe(85);
  });

  it("keeps a target grade of 0, not the default 85", () => {
    expect(resolveTargetGrade(0)).toBe(0);
  });
});

describe("parsePercentInput", () => {
  it.each([
    ["85", 85],
    ["72.5", 72.5],
    ["72,5", 72.5],
    ["85.", 85],
    ["0", 0],
    ["100", 100],
  ])("reads %j as %f", (raw, target) => {
    expect(parsePercentInput(raw)).toBe(target);
  });

  it.each(["", "  ", "-", ".", "abc", "85abc", "17/", "17/20"])(
    "gives nothing to save for %j, so the saved target stays",
    (raw) => {
      expect(parsePercentInput(raw)).toBeNull();
    },
  );

  it.each([
    ["150", 100],
    ["100.5", 100],
    ["-5", 0],
  ])("clamps %j to %f", (raw, target) => {
    expect(parsePercentInput(raw)).toBe(target);
  });
});

describe("targetToSave", () => {
  it("saves a typed target that differs from the saved one", () => {
    expect(targetToSave(72.5, 85)).toBe(72.5);
    expect(targetToSave(0, 85)).toBe(0);
  });

  it("saves nothing when the typed target is the saved one", () => {
    expect(targetToSave(85, 85)).toBeNull();
  });

  it("saves nothing when the field was left without a number", () => {
    expect(targetToSave(null, 85)).toBeNull();
  });

  it("deleting 85 digit by digit and leaving the field keeps 85", () => {
    let typed: number | null = null;
    for (const raw of ["8", ""]) typed = parsePercentInput(raw);
    expect(targetToSave(typed, 85)).toBeNull();
  });

  it("typing 72.5 saves 72.5 once, not each keystroke's value", () => {
    let typed: number | null = null;
    for (const raw of ["7", "72", "72.", "72.5"]) typed = parsePercentInput(raw);
    expect(targetToSave(typed, 85)).toBe(72.5);
  });
});

describe("weightEdit", () => {
  const row = makeAssessment({ id: "a1", weight: 20, mark: 80, status: "Submitted" });

  it("edits the weight and keeps the mark and status", () => {
    expect(weightEdit(row, "25", 20)).toEqual({ mark: 80, weight: 25, status: "Submitted" });
  });

  it("clamps the weight to 0 to 100", () => {
    expect(weightEdit(row, "150", 20)?.weight).toBe(100);
    expect(weightEdit(row, "-5", 20)?.weight).toBe(0);
  });

  it("saves a typed 0", () => {
    expect(weightEdit(row, "0", 20)?.weight).toBe(0);
  });

  it.each(["", " ", "-", ".", "abc"])(
    "gives nothing to save for %j when nothing is unsaved, so the saved weight stays",
    (raw) => {
      expect(weightEdit(row, raw, 20)).toBeNull();
    },
  );

  it("deleting 10 digit by digit doesn't leave the 1 to save", () => {
    const saved = makeAssessment({ id: "a1", weight: 10, mark: null, status: "Not started" });
    let shown = saved;
    for (const raw of ["1", ""]) {
      const edit = weightEdit(shown, raw, saved.weight);
      if (edit) shown = { ...shown, ...edit };
    }
    expect(shown.weight).toBe(10);
  });

  it("sends a missing mark as null", () => {
    expect(weightEdit(makeAssessment({ mark: undefined }), "5", 10)?.mark).toBeNull();
  });
});

describe("breakdownStatus", () => {
  const now = new Date(2026, 9, 15, 12, 0);
  const row = (status: AssessmentStatus, dueDate: string, dueTime = "23:59") =>
    makeAssessment({ status, dueDate, dueTime });

  it("is submitted for a Submitted assessment, before or after its due date", () => {
    expect(breakdownStatus(row("Submitted", "2026-10-20"), now)).toBe("submitted");
    expect(breakdownStatus(row("Submitted", "2026-10-01"), now)).toBe("submitted");
  });

  it.each(["Not started", "In progress"] as const)(
    "is pending for %s before the due moment",
    (s) => {
      expect(breakdownStatus(row(s, "2026-10-20"), now)).toBe("pending");
      expect(breakdownStatus(row(s, "2026-10-15", "12:00"), now)).toBe("pending");
    },
  );

  it.each(["Not started", "In progress"] as const)("is overdue for %s once it has passed", (s) => {
    expect(breakdownStatus(row(s, "2026-10-15", "11:59"), now)).toBe("overdue");
    expect(breakdownStatus(row(s, "2026-10-01"), now)).toBe("overdue");
  });

  it("is missed for a Missed assessment due later (it counts as 0)", () => {
    expect(breakdownStatus(row("Missed", "2026-10-20"), now)).toBe("missed");
  });

  it("is missed for a Missed assessment past its due date", () => {
    expect(breakdownStatus(row("Missed", "2026-10-01"), now)).toBe("missed");
  });

  it.each(["Not started", "In progress"] as const)(
    "is review for a flagged %s, even past its placeholder date",
    (s) => {
      const flagged = (dueDate: string) =>
        makeAssessment({ status: s, dueDate, needsReview: true });
      expect(breakdownStatus(flagged("2026-10-01"), now)).toBe("review");
      expect(breakdownStatus(flagged("2026-10-20"), now)).toBe("review");
    },
  );

  it("a flagged assessment that is Submitted or Missed keeps that marker", () => {
    const flagged = (status: AssessmentStatus) =>
      makeAssessment({ status, dueDate: "2026-10-01", needsReview: true });
    expect(breakdownStatus(flagged("Submitted"), now)).toBe("submitted");
    expect(breakdownStatus(flagged("Missed"), now)).toBe("missed");
  });
});

describe("currentGradeView", () => {
  it("shows the grade with one decimal, as the meter draws it", () => {
    expect(currentGradeView(86.04)).toEqual({ value: 86, text: "86.0" });
    expect(currentGradeView(89.96)).toEqual({ value: 90, text: "90.0" });
  });
});

describe("earnedPoints", () => {
  it.each([
    ["a mark's share of the weight", submitted(80, 25), 20],
    ["a mark of 0", submitted(0, 25), 0],
    ["a missed assessment without a mark", missed(null, 25), 0],
    ["a missed assessment with a mark", missed(40, 25), 10],
    ["nothing yet without a mark", notStarted(25), null],
    ["nothing yet for work handed in and not marked", submitted(null, 25), null],
    [
      "nothing for a mark on In progress work",
      makeAssessment({ status: "In progress", mark: 80, weight: 25 }),
      null,
    ],
    [
      "nothing for a mark on Not started work",
      makeAssessment({ status: "Not started", mark: 80, weight: 25 }),
      null,
    ],
    [
      "nothing for a mark of 0 on In progress work",
      makeAssessment({ status: "In progress", mark: 0, weight: 25 }),
      null,
    ],
  ])("counts %s", (_, assessment, points) => {
    expect(earnedPoints(assessment)).toBe(points);
  });
});

describe("formatPercent", () => {
  it("shows a whole number without decimals", () => {
    expect(formatPercent(40)).toBe("40%");
    expect(formatPercent(0)).toBe("0%");
  });

  it("keeps the decimals a weight has, two at most", () => {
    expect(formatPercent(12.5)).toBe("12.5%");
    expect(formatPercent(33.333)).toBe("33.33%");
    expect(formatPercent(0.1 + 0.2)).toBe("0.3%");
  });
});

describe("bonus assessments", () => {
  const assignments = submitted(80, 60);
  const finalExam = notStarted(40);
  const points = (list: Assessment[]) => list.reduce((sum, a) => sum + (earnedPoints(a) ?? 0), 0);

  it("a skipped bonus changes nothing", () => {
    const course = [assignments, finalExam, bonus("Missed", null, 5)];
    expect(computeCurrentGrade(course)).toBeCloseTo(80);
    expect(calculateRequiredGrade(course, 85, computeTotalWeight(course))).toBeCloseTo(92.5);
    expect(points(course)).toBeCloseTo(48);
  });

  it.each([
    ["no bonus", [assignments, finalExam], 85, 80, 92.5, 48],
    ["bonus Missed", [assignments, finalExam, bonus("Missed", null)], 85, 80, 92.5, 48],
    ["bonus Not started", [assignments, finalExam, bonus("Not started", null)], 85, 80, 92.5, 48],
    [
      "bonus Submitted without a mark",
      [assignments, finalExam, bonus("Submitted", null)],
      85,
      80,
      92.5,
      48,
    ],
    ["bonus marked 0", [assignments, finalExam, bonus("Submitted", 0)], 85, 80, 92.5, 48],
    ["bonus marked 60", [assignments, finalExam, bonus("Submitted", 60)], 85, 83, 85, 51],
    [
      "bonus marked 100 with final still left",
      [assignments, finalExam, bonus("Submitted", 100)],
      85,
      85,
      80,
      53,
    ],
    [
      "only the bonus marked (100)",
      [notStarted(60), finalExam, bonus("Submitted", 100)],
      85,
      null,
      80,
      5,
    ],
    [
      "everything marked: 80, 90, bonus 100",
      [assignments, submitted(90, 40), bonus("Submitted", 100)],
      85,
      89,
      null,
      89,
    ],
    [
      "over 100: 100, 98, bonus 100",
      [submitted(100, 60), submitted(98, 40), bonus("Submitted", 100)],
      85,
      104.2,
      null,
      104.2,
    ],
    [
      "regular total 90: 50% at 80, 40% left, bonus 100, target 80",
      [submitted(80, 50), notStarted(40), bonus("Submitted", 100)],
      80,
      85,
      68.75,
      45,
    ],
    [
      "regular total 110: 60% at 80, 50% left, bonus 100, target 85",
      [assignments, notStarted(50), bonus("Submitted", 100)],
      85,
      85,
      80,
      53,
    ],
  ])("%s", (_label, course, target, expectedCurrent, expectedNeeded, expectedPoints) => {
    const current = computeCurrentGrade(course);
    if (expectedCurrent === null) expect(current).toBeNull();
    else expect(current).toBeCloseTo(expectedCurrent);

    const needed = calculateRequiredGrade(course, target, computeTotalWeight(course));
    if (expectedNeeded === null) expect(needed).toBeNull();
    else expect(needed).toBeCloseTo(expectedNeeded);

    expect(points(course)).toBeCloseTo(expectedPoints);
  });

  it("ignores a mark on an In progress bonus in both grades and the points", () => {
    const course = [assignments, finalExam, bonus("In progress", 100)];
    expect(computeCurrentGrade(course)).toBeCloseTo(80);
    expect(calculateRequiredGrade(course, 85, computeTotalWeight(course))).toBeCloseTo(92.5);
    expect(points(course)).toBeCloseTo(48);
  });

  it("gives null grades and 0 total weight for a bonus-only course", () => {
    const course = [bonus("Submitted", 100)];
    expect(computeTotalWeight(course)).toBe(0);
    expect(computeCurrentGrade(course)).toBeNull();
    expect(calculateRequiredGrade(course, 85, computeTotalWeight(course))).toBeNull();
  });

  it("lands on the target when scoring the needed mark on a course whose regular weights aren't 100", () => {
    expect(
      computeCurrentGrade([submitted(80, 50), submitted(68.75, 40), bonus("Submitted", 100)]),
    ).toBeCloseTo(80);
    expect(
      computeCurrentGrade([submitted(80, 60), submitted(80, 50), bonus("Submitted", 100)]),
    ).toBeCloseTo(85);
  });

  it("goes negative when a bonus secures the target", () => {
    const course = [submitted(100, 60), finalExam, bonus("Submitted", 100)];
    expect(calculateRequiredGrade(course, 60, computeTotalWeight(course))).toBeCloseTo(-12.5);
  });

  it("splits regular and bonus weight totals", () => {
    const course = [assignments, finalExam, bonus("Not started", null, 5)];
    expect(computeTotalWeight(course)).toBe(100);
    expect(computeBonusWeight(course)).toBe(5);
  });
});

describe("hasBonusLeft", () => {
  it("is true for an ungraded weighted bonus that isn't Missed", () => {
    expect(hasBonusLeft([bonus("Not started", null)])).toBe(true);
    expect(hasBonusLeft([bonus("Submitted", null)])).toBe(true);
  });

  it("is false for Missed, marked, zero-weight or regular work", () => {
    expect(hasBonusLeft([bonus("Missed", null)])).toBe(false);
    expect(hasBonusLeft([bonus("Submitted", 80)])).toBe(false);
    expect(hasBonusLeft([bonus("Not started", null, 0)])).toBe(false);
    expect(hasBonusLeft([notStarted(10)])).toBe(false);
  });
});

describe("weightText", () => {
  it("formats regular and bonus weights", () => {
    expect(weightText({ weight: 5 })).toBe("5%");
    expect(weightText({ weight: 5, isBonus: true })).toBe("5% bonus");
    expect(weightText({ weight: 0, isBonus: true })).toBe("Bonus");
    expect(weightText({ weight: 5, isBonus: true }, false)).toBe("Bonus");
    expect(weightText({ weight: 0 })).toBeNull();
    expect(weightText({ weight: 5 }, false)).toBeNull();
  });
});

describe("weightNote", () => {
  it("formats bonus, best-of and regular notes", () => {
    expect(weightNote({ isBonus: true })).toBe(" (bonus)");
    expect(weightNote({ bestOf: { group: "q", count: 8, of: 10 } })).toBe(" (best 8 of 10)");
    expect(weightNote({ bestOf: { group: "q", count: 8, of: 7 } })).toBe(" (best 8)");
    expect(weightNote({ isBonus: true, bestOf: { group: "q", count: 8, of: 10 } })).toBe(
      " (bonus)",
    );
    expect(weightNote({})).toBe("");
  });
});

describe("best-of groups", () => {
  const quiz = (
    status: AssessmentStatus,
    mark: number | null,
    weight = 2.5,
    group = "q",
    count = 8,
    of = 10,
  ) => makeAssessment({ status, mark, weight, bestOf: { group, count, of } });
  const repeat = (n: number, make: () => Assessment) => Array.from({ length: n }, make);
  const base = () => [submitted(80, 40), notStarted(40)];

  it.each<{
    name: string;
    course: () => Assessment[];
    target: number;
    total: number;
    current: number | null;
    needed: number | null;
    points: number;
  }>([
    {
      name: "no quiz graded",
      course: () => [...base(), ...repeat(10, () => quiz("Not started", null))],
      target: 85,
      total: 100,
      current: 80,
      needed: 88.3333333333,
      points: 32,
    },
    {
      name: "8 at 90, 2 Missed",
      course: () => [
        ...base(),
        ...repeat(8, () => quiz("Submitted", 90)),
        ...repeat(2, () => quiz("Missed", null)),
      ],
      target: 85,
      total: 100,
      current: 83.3333333333,
      needed: 87.5,
      points: 50,
    },
    {
      name: "same, not grouped (unchanged)",
      course: () => [
        ...base(),
        ...repeat(8, () => submitted(90, 2.5)),
        ...repeat(2, () => missed(null, 2.5)),
      ],
      target: 85,
      total: 105,
      current: 76.9230769231,
      needed: 98.125,
      points: 50,
    },
    {
      name: "7 at 90, 3 Missed",
      course: () => [
        ...base(),
        ...repeat(7, () => quiz("Submitted", 90)),
        ...repeat(3, () => quiz("Missed", null)),
      ],
      target: 85,
      total: 100,
      current: 79.5833333333,
      needed: 93.125,
      points: 47.75,
    },
    {
      name: "3 Missed, 7 left",
      course: () => [
        ...base(),
        ...repeat(3, () => quiz("Missed", null)),
        ...repeat(7, () => quiz("Not started", null)),
      ],
      target: 85,
      total: 100,
      current: 75.2941176471,
      needed: 92.1739130435,
      points: 32,
    },
    {
      name: "1 Missed, one 90, 8 left",
      course: () => [
        ...base(),
        quiz("Missed", null),
        quiz("Submitted", 90),
        ...repeat(8, () => quiz("Not started", null)),
      ],
      target: 85,
      total: 100,
      current: 80.5882352941,
      needed: 88.2608695652,
      points: 34.25,
    },
    {
      name: "1 Missed, one 90, 8 left, past the bend at 90",
      course: () => [
        ...base(),
        quiz("Missed", null),
        quiz("Submitted", 90),
        ...repeat(8, () => quiz("Not started", null)),
      ],
      target: 90,
      total: 100,
      current: 80.5882352941,
      needed: 96.6666666667,
      points: 34.25,
    },
    {
      name: "marks 50, 55, 60 ... 90, 100 (no 95)",
      course: () => [
        ...base(),
        ...[50, 60, 70, 80, 90, 100, 55, 65, 75, 85].map((m) => quiz("Submitted", m)),
      ],
      target: 85,
      total: 100,
      current: 79.375,
      needed: 93.4375,
      points: 47.625,
    },
    {
      name: "8 at 90, 2 Missed, 5% bonus at 100",
      course: () => [
        ...base(),
        ...repeat(8, () => quiz("Submitted", 90)),
        ...repeat(2, () => quiz("Missed", null)),
        bonus("Submitted", 100, 5),
      ],
      target: 85,
      total: 100,
      current: 88.3333333333,
      needed: 75,
      points: 55,
    },
    {
      name: "only 7 quizzes listed, none graded",
      course: () => [...base(), ...repeat(7, () => quiz("Not started", null, 2.5, "q", 8, 7))],
      target: 85,
      total: 97.5,
      current: 80,
      needed: 88.4782608696,
      points: 32,
    },
  ])("$name", ({ course, target, total, current, needed, points }) => {
    const list = course();
    const totalWeight = computeTotalWeight(list);
    expect(totalWeight).toBe(total);
    if (current === null) expect(computeCurrentGrade(list)).toBeNull();
    else expect(computeCurrentGrade(list)).toBeCloseTo(current, 3);
    if (needed === null) expect(calculateRequiredGrade(list, target, totalWeight)).toBeNull();
    else expect(calculateRequiredGrade(list, target, totalWeight)).toBeCloseTo(needed, 3);
    expect(computePoints(list)).toBeCloseTo(points, 3);
  });

  it("handles one quiz left across secured, reachable and out-of-reach targets", () => {
    const course = [
      submitted(80, 40),
      submitted(85, 40),
      ...repeat(8, () => quiz("Submitted", 80)),
      quiz("Submitted", 60),
      quiz("Not started", null),
    ];
    const total = computeTotalWeight(course);
    expect(total).toBe(100);
    expect(computeCurrentGrade(course)).toBeCloseTo(82, 3);
    expect(computePoints(course)).toBeCloseTo(82, 3);
    expect(calculateRequiredGrade(course, 82, total)).toBeCloseTo(0, 3);
    expect(calculateRequiredGrade(course, 82.25, total)).toBeCloseTo(90, 3);
    expect(calculateRequiredGrade(course, 83, total)).toBeCloseTo(120, 3);
  });

  it("ranks unequal-weight items by points", () => {
    const item = (status: AssessmentStatus, mark: number | null, weight: number) =>
      quiz(status, mark, weight, "u", 2, 3);

    const a5 = item("Submitted", 100, 5);
    const b5 = item("Submitted", 60, 5);
    const c10 = item("Submitted", 50, 10);
    const allGraded = [submitted(80, 85), a5, b5, c10];
    expect(computeTotalWeight(allGraded)).toBe(100);
    expect(computeCurrentGrade(allGraded)).toBeCloseTo(78, 3);
    expect(calculateRequiredGrade(allGraded, 80, 100)).toBeNull();
    const counted = countedAssessments(allGraded);
    expect(counted.has(a5)).toBe(true);
    expect(counted.has(c10)).toBe(true);
    expect(counted.has(b5)).toBe(false);

    const oneLeft = [
      submitted(80, 85),
      item("Submitted", 100, 5),
      item("Submitted", 60, 5),
      item("Not started", null, 10),
    ];
    expect(computeTotalWeight(oneLeft)).toBe(100);
    expect(computeCurrentGrade(oneLeft)).toBeCloseTo(80, 3);
    expect(calculateRequiredGrade(oneLeft, 80, 100)).toBeCloseTo(70, 3);
    expect(computePoints(oneLeft)).toBeCloseTo(76, 3);
  });

  it("gives null current grade when only a free-skipped Missed quiz is graded", () => {
    const course = [quiz("Missed", null), ...repeat(9, () => quiz("Not started", null))];
    expect(computeTotalWeight(course)).toBe(20);
    expect(computeCurrentGrade(course)).toBeNull();
    expect(calculateRequiredGrade(course, 80, 20)).toBeCloseTo(80, 3);
  });

  it("handles best 1 of two 20% midterms with one marked 60", () => {
    const course = [
      quiz("Submitted", 60, 20, "m", 1, 2),
      quiz("Not started", null, 20, "m", 1, 2),
      notStarted(80),
    ];
    expect(computeTotalWeight(course)).toBe(100);
    expect(computeCurrentGrade(course)).toBeCloseTo(60, 3);
    expect(calculateRequiredGrade(course, 80, 100)).toBeCloseTo(80, 3);
  });

  it("handles two groups in one course and drops exactly one on equal marks", () => {
    const q1 = quiz("Submitted", 80, 10, "q", 1, 2);
    const q2 = quiz("Submitted", 80, 10, "q", 1, 2);
    const l1 = quiz("Submitted", 90, 10, "l", 1, 2);
    const l2 = quiz("Not started", null, 10, "l", 1, 2);
    const course = [submitted(70, 80), q1, q2, l1, l2];

    const counted = countedAssessments(course);
    expect(counted.has(q1)).toBe(true);
    expect(counted.has(q2)).toBe(false);
    expect(computeTotalWeight(course)).toBe(100);

    const needed = calculateRequiredGrade(course, 74, 100)!;
    const finished = course.map((a) =>
      a === l2 ? { ...a, status: "Submitted" as const, mark: needed } : a,
    );
    expect(computeCurrentGrade(finished)).toBeCloseTo(74, 6);
  });

  it("lands on the target when scoring the needed mark on everything left across generated courses", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    for (let i = 0; i < 500; i++) {
      const list: Assessment[] = [
        submitted(next() * 100, 30),
        next() < 0.5 ? notStarted(30) : submitted(next() * 100, 30),
      ];
      const n = 1 + Math.floor(next() * 7);
      const k = 1 + Math.floor(next() * 6);
      const equalWeight = next() < 0.6;
      for (let j = 0; j < n; j++) {
        const roll = next();
        const weight = equalWeight ? 4 : 1 + Math.floor(next() * 8);
        if (roll < 0.4) list.push(quiz("Not started", null, weight, "q", k, n));
        else if (roll < 0.6) list.push(quiz("Missed", null, weight, "q", k, n));
        else list.push(quiz("Submitted", next() * 110, weight, "q", k, n));
      }

      const target = next() * 110;
      const total = computeTotalWeight(list);
      const needed = calculateRequiredGrade(list, target, total);
      if (needed === null || needed <= 0) continue;

      const finished = list.map((a) =>
        !a.isBonus && a.status === "Not started"
          ? { ...a, status: "Submitted" as const, mark: needed }
          : a,
      );
      expect(computeCurrentGrade(finished)).toBeCloseTo(target, 5);
    }
  });
});

describe("breakdownStatus with a school zone", () => {
  it("turns overdue at the school's moment", () => {
    const due = new Date(Date.UTC(2026, 9, 16, 3, 59));
    const row = makeAssessment({ dueDate: "2026-10-15", dueAt: due });
    expect(breakdownStatus(row, new Date(due.getTime() - 60_000))).toBe("pending");
    expect(breakdownStatus(row, new Date(due.getTime() + 60_000))).toBe("overdue");
  });
});
