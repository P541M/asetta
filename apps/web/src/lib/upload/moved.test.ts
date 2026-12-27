import { describe, expect, it } from "vitest";
import type { ExtractionResult, MovedAssessment } from "../../types/upload";
import { formatDue } from "../../utils/dateUtils";
import { newAssessments } from "./alreadyThere";
import {
  answeredResult,
  didMove,
  moveCheckData,
  movedAssessments,
  movesAnswerText,
  movesQuestion,
  moveStep,
  type SavedOutline,
  type SemesterAssessment,
} from "./moved";
import { normalizeExtractedAssessment, type ExtractedAssessment } from "./normalize";

const UPLOAD_DAY = "2026-10-15";

const found = (
  assignmentName: string,
  dueDate?: string,
  { courseName = "CIS 3760", dueTime = "23:59", weight = 10, localDate = UPLOAD_DAY } = {},
): ExtractedAssessment =>
  normalizeExtractedAssessment(
    { courseName, assignmentName, dueDate, dueTime, weight },
    { fallbackCourseName: "", fallbackAssignmentName: "", localDate },
  );

const savedDoc = (
  id: string,
  assignmentName: string,
  dueDate?: string,
  extra: Partial<SemesterAssessment> & {
    courseName?: string;
    dueTime?: unknown;
    needsReview?: unknown;
  } = {},
): SemesterAssessment => ({
  id,
  courseName: "CIS 3760",
  assignmentName,
  ...(dueDate !== undefined ? { dueDate } : {}),
  dueTime: "23:59",
  ...extra,
});

const saveOutline = (
  semester: SemesterAssessment[],
  assessments: ExtractedAssessment[],
  idPrefix = "copy",
): SavedOutline => {
  const added = newAssessments(assessments, semester).map((assessment, index) => ({
    id: `${idPrefix}-${index + 1}`,
    assessment,
  }));
  return { semester, found: assessments, added };
};

const sampleMove = (overrides: Partial<MovedAssessment> = {}): MovedAssessment => ({
  id: "saved-1",
  courseName: "CIS 3760",
  assignmentName: "Midterm",
  from: { dueDate: "2026-11-02", dueTime: "18:00" },
  to: { dueDate: "2026-11-09", dueTime: "18:00" },
  copy: { id: "copy-1", weight: 25 },
  ...overrides,
});

describe("movedAssessments", () => {
  it("reports a name found once and saved once on another date", () => {
    const semester = [
      savedDoc("a1", "Assignment 1", "2026-10-20"),
      savedDoc("m1", "Midterm", "2026-11-02", { dueTime: "18:00" }),
    ];
    const outline = saveOutline(semester, [
      found("Assignment 1", "2026-10-20"),
      found("Midterm", "2026-11-09", { dueTime: "18:00", weight: 25 }),
    ]);

    expect(movedAssessments([outline])).toEqual([
      {
        id: "m1",
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        from: { dueDate: "2026-11-02", dueTime: "18:00" },
        to: { dueDate: "2026-11-09", dueTime: "18:00" },
        copy: { id: "copy-1", weight: 25 },
      },
    ]);
  });

  it("leaves repeated names alone", () => {
    const twiceInOutline = saveOutline(
      [savedDoc("q1", "Quiz", "2026-10-20")],
      [found("Quiz", "2026-10-20"), found("Quiz", "2026-10-27")],
    );
    expect(movedAssessments([twiceInOutline])).toEqual([]);

    const twiceInSemester = saveOutline(
      [savedDoc("q1", "Quiz", "2026-10-20"), savedDoc("q2", "Quiz", "2026-10-27")],
      [found("Quiz", "2026-11-03")],
    );
    expect(movedAssessments([twiceInSemester])).toEqual([]);

    const twiceInBoth = saveOutline(
      [savedDoc("q1", "Quiz", "2026-10-20"), savedDoc("q2", "Quiz", "2026-10-27")],
      [found("Quiz", "2026-10-20"), found("Quiz", "2026-11-03")],
    );
    expect(movedAssessments([twiceInBoth])).toEqual([]);
  });

  it("reports one move for the same outline picked twice", () => {
    const initial = [savedDoc("m1", "Midterm", "2026-11-02", { dueTime: "18:00" })];
    const revised = [found("Midterm", "2026-11-09", { dueTime: "18:00", weight: 25 })];
    const first = saveOutline(initial, revised, "first");
    const afterFirst: SemesterAssessment[] = [
      ...initial,
      ...first.added.map(({ id, assessment }) => ({ id, ...assessment })),
    ];
    const second = saveOutline(afterFirst, revised, "second");

    expect(movedAssessments([first, second])).toEqual([
      {
        id: "m1",
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        from: { dueDate: "2026-11-02", dueTime: "18:00" },
        to: { dueDate: "2026-11-09", dueTime: "18:00" },
        copy: { id: "first-1", weight: 25 },
      },
    ]);
  });

  it("reports nothing when two outlines in one upload give different dates", () => {
    const initial = [savedDoc("m1", "Midterm", "2026-11-02")];
    const original = [found("Midterm", "2026-11-02")];
    const revised = [found("Midterm", "2026-11-09")];

    const origFirst = saveOutline(initial, original, "orig");
    const revSecond = saveOutline(initial, revised, "rev");
    expect(movedAssessments([origFirst, revSecond])).toEqual([]);

    const revFirst = saveOutline(initial, revised, "rev");
    const afterRev: SemesterAssessment[] = [
      ...initial,
      ...revFirst.added.map(({ id, assessment }) => ({ id, ...assessment })),
    ];
    const origSecond = saveOutline(afterRev, original, "orig");
    expect(movedAssessments([revFirst, origSecond])).toEqual([]);
  });

  it("reports nothing against what the same upload added", () => {
    const first = saveOutline([], [found("Midterm", "2026-11-02")], "first");
    const afterFirst: SemesterAssessment[] = first.added.map(({ id, assessment }) => ({
      id,
      ...assessment,
    }));
    const second = saveOutline(afterFirst, [found("Midterm", "2026-11-09")], "second");

    expect(movedAssessments([first, second])).toEqual([]);
  });

  it("reports nothing for a saved date it can't read, or when the outline gives none", () => {
    const savedUnreadableDate = saveOutline(
      [savedDoc("f1", "Final exam", "not-a-date")],
      [found("Final exam", "2026-12-12")],
    );
    expect(movedAssessments([savedUnreadableDate])).toEqual([]);

    const foundFlagged = saveOutline(
      [savedDoc("f1", "Final exam", "2026-12-12")],
      [found("Final exam", undefined)],
    );
    expect(movedAssessments([foundFlagged])).toEqual([]);
  });

  it("reports a saved one with no date that the outline now dates", () => {
    const flagged = saveOutline(
      [savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true })],
      [found("Final exam", "2026-12-12", { dueTime: "19:00", weight: 40 })],
    );
    expect(movedAssessments([flagged])).toEqual([
      {
        id: "f1",
        courseName: "CIS 3760",
        assignmentName: "Final exam",
        from: { dueDate: null, dueTime: "23:59" },
        to: { dueDate: "2026-12-12", dueTime: "19:00" },
        copy: { id: "copy-1", weight: 40 },
      },
    ]);

    for (const dueDate of [undefined, ""]) {
      const missing = saveOutline(
        [savedDoc("f1", "Final exam", dueDate)],
        [found("Final exam", "2026-12-12")],
      );
      expect(movedAssessments([missing]).map((move) => move.from.dueDate)).toEqual([null]);
    }
  });

  it("reports one whose placeholder is the outline's date", () => {
    const outline = saveOutline(
      [savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true })],
      [found("Final exam", UPLOAD_DAY)],
    );

    expect(movedAssessments([outline])).toHaveLength(1);
  });

  it("keeps the time of an undated one when the outline gives none", () => {
    const outline = saveOutline(
      [savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true, dueTime: "19:00" })],
      [found("Final exam", "2026-12-12", { dueTime: "23:59" })],
    );

    expect(movedAssessments([outline])).toEqual([
      expect.objectContaining({ to: { dueDate: "2026-12-12", dueTime: "19:00" } }),
    ]);
  });

  it("leaves repeated names alone when a saved one has no date", () => {
    const flagged = (id: string) => savedDoc(id, "Quiz", UPLOAD_DAY, { needsReview: true });
    const cases = [
      {
        outline: saveOutline(
          [flagged("q1")],
          [found("Quiz", "2026-10-20"), found("Quiz", "2026-10-27")],
        ),
        added: 2,
      },
      {
        outline: saveOutline([flagged("q1"), flagged("q2")], [found("Quiz", "2026-11-03")]),
        added: 1,
      },
      {
        outline: saveOutline(
          [flagged("q1"), savedDoc("q2", "Quiz", "2026-10-27")],
          [found("Quiz", "2026-11-03")],
        ),
        added: 1,
      },
      {
        outline: saveOutline([flagged("q1")], [found("Quiz"), found("Quiz", "2026-11-03")]),
        added: 1,
      },
    ];

    for (const { outline, added } of cases) {
      expect(movedAssessments([outline])).toEqual([]);
      expect(outline.added).toHaveLength(added);
    }
  });

  it("asks once when one outline still gives no date and another does", () => {
    const outlinesInTurn = (
      initial: SemesterAssessment[],
      first: ExtractedAssessment[],
      second: ExtractedAssessment[],
    ) => {
      const one = saveOutline(initial, first, "first");
      const after = [...initial, ...one.added.map(({ id, assessment }) => ({ id, ...assessment }))];
      return [one, saveOutline(after, second, "second")];
    };
    const tba = [found("Final exam")];
    const flagged = [savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true })];
    const dated = [found("Final exam", "2026-12-12")];

    expect(movedAssessments(outlinesInTurn(flagged, tba, dated))).toHaveLength(1);
    expect(movedAssessments(outlinesInTurn(flagged, dated, tba))).toHaveLength(1);

    const saved = [savedDoc("m1", "Final exam", "2026-11-02")];
    const revised = [found("Final exam", "2026-11-09")];
    expect(movedAssessments(outlinesInTurn(saved, tba, revised))).toEqual([]);
    expect(movedAssessments(outlinesInTurn(saved, revised, tba))).toEqual([]);
  });

  it("reports moved and newly dated ones together", () => {
    const semester = [
      savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true }),
      savedDoc("m1", "Midterm", "2026-11-02"),
    ];
    const outline = saveOutline(semester, [
      found("Final exam", "2026-12-12"),
      found("Midterm", "2026-11-09"),
    ]);

    expect(movedAssessments([outline]).map((move) => [move.id, move.from.dueDate])).toEqual([
      ["m1", "2026-11-02"],
      ["f1", null],
    ]);
  });

  it("reports nothing when only the time differs", () => {
    const semester = [savedDoc("m1", "Midterm", "2026-11-02", { dueTime: "10:00" })];
    const outline = saveOutline(semester, [found("Midterm", "2026-11-02", { dueTime: "18:00" })]);

    expect(movedAssessments([outline])).toEqual([]);
  });

  it("reports finished and past assessments too", () => {
    const semester = [
      savedDoc("m1", "Midterm", "2025-11-02"),
      savedDoc("l1", "Lab 1", "2026-10-01"),
    ];
    const outline = saveOutline(semester, [
      found("Midterm", "2026-11-09"),
      found("Lab 1", "2025-09-20"),
    ]);

    expect(movedAssessments([outline]).map((m) => m.id)).toEqual(["l1", "m1"]);
  });

  it("keeps the saved time when the outline gives none, and takes the outline's otherwise", () => {
    const semester = [
      savedDoc("e1", "Exam 1", "2026-11-02", { dueTime: "10:00" }),
      savedDoc("e2", "Exam 2", "2026-11-05", { dueTime: "10:00" }),
    ];
    const outline = saveOutline(semester, [
      found("Exam 1", "2026-11-09", { dueTime: "23:59" }),
      found("Exam 2", "2026-11-12", { dueTime: "14:30" }),
    ]);

    expect(movedAssessments([outline])).toEqual([
      expect.objectContaining({
        id: "e1",
        from: { dueDate: "2026-11-02", dueTime: "10:00" },
        to: { dueDate: "2026-11-09", dueTime: "10:00" },
      }),
      expect.objectContaining({
        id: "e2",
        from: { dueDate: "2026-11-05", dueTime: "10:00" },
        to: { dueDate: "2026-11-12", dueTime: "14:30" },
      }),
    ]);
  });

  it("matches courses and names the way repeats are matched", () => {
    const semester = [savedDoc("m1", "Midterm Exam", "2026-11-02", { courseName: "CIS*3760" })];
    const outline = saveOutline(semester, [
      found("MIDTERM  exam", "2026-11-09", { courseName: "cis 3760" }),
    ]);

    expect(movedAssessments([outline])).toEqual([
      expect.objectContaining({
        id: "m1",
        courseName: "CIS*3760",
        assignmentName: "Midterm Exam",
      }),
    ]);
  });
});

describe("moveStep", () => {
  const move = sampleMove();
  const saved = { dueDate: "2026-11-02", dueTime: "18:00", status: "Not started" };
  const copy = { dueDate: "2026-11-09", dueTime: "18:00", status: "Not started", weight: 25 };

  it("writes while both are as the upload left them", () => {
    expect(moveStep(move, saved, copy)).toBe("write");
    expect(moveStep(move, saved, undefined)).toBe("write");
  });

  it("is done when an earlier try went through", () => {
    expect(moveStep(move, { ...saved, dueDate: "2026-11-09" }, undefined)).toBe("done");
  });

  it.each([
    ["saved deleted", undefined, copy],
    ["saved redated", { ...saved, dueDate: "2026-11-15" }, copy],
    ["saved retimed", { ...saved, dueTime: "19:00" }, copy],
    ["saved flagged", { ...saved, needsReview: true }, copy],
    ["copy has a note", saved, { ...copy, notes: "<p>Mine</p>" }],
    ["copy has a mark", saved, { ...copy, mark: 80 }],
    ["copy changed status", saved, { ...copy, status: "In progress" }],
    ["copy changed weight", saved, { ...copy, weight: 30 }],
    ["copy changed date", saved, { ...copy, dueDate: "2026-11-10" }],
    ["copy has updatedAt", saved, { ...copy, updatedAt: new Date(2026, 9, 15, 12, 0) }],
  ])("is changed when %s", (_label, savedDocData, copyDocData) => {
    expect(moveStep(move, savedDocData, copyDocData)).toBe("changed");
  });

  const undated = sampleMove({
    from: { dueDate: null, dueTime: "23:59" },
    to: { dueDate: "2026-12-12", dueTime: "19:00" },
  });
  const flagged = { dueDate: UPLOAD_DAY, dueTime: "23:59", needsReview: true };
  const datedCopy = { ...copy, dueDate: "2026-12-12", dueTime: "19:00" };

  it("writes a date to one that still has none", () => {
    expect(moveStep(undated, flagged, datedCopy)).toBe("write");
    expect(moveStep(undated, flagged, undefined)).toBe("write");
    expect(moveStep(undated, { dueTime: "23:59" }, datedCopy)).toBe("write");
  });

  it("writes, not done, when the placeholder is the outline's date and the copy is gone", () => {
    expect(moveStep(undated, { ...flagged, dueDate: "2026-12-12" }, undefined)).toBe("write");
  });

  it("writes when the undated one gained a mark, notes and a status", () => {
    const worked = { ...flagged, mark: 90, notes: "<p>Mine</p>", status: "Submitted" };
    expect(moveStep(undated, worked, datedCopy)).toBe("write");
  });

  it("is done when the undated one already has the date and the copy is gone", () => {
    expect(moveStep(undated, { dueDate: "2026-12-12", dueTime: "19:00" }, undefined)).toBe("done");
  });

  it.each([
    ["saved deleted", undefined, datedCopy],
    ["saved dated by the student", { dueDate: "2026-12-15", dueTime: "23:59" }, datedCopy],
    [
      "saved given the outline's day with the copy still there",
      { dueDate: "2026-12-12", dueTime: "23:59" },
      datedCopy,
    ],
    ["saved retimed", { ...flagged, dueTime: "17:00" }, datedCopy],
    ["copy has a note", flagged, { ...datedCopy, notes: "<p>Mine</p>" }],
  ])("is changed for an undated one when %s", (_label, savedDocData, copyDocData) => {
    expect(moveStep(undated, savedDocData, copyDocData)).toBe("changed");
  });
});

describe("answeredResult, didMove and movesAnswerText", () => {
  const m1 = sampleMove({ id: "m1", courseName: "CIS*3760", assignmentName: "Midterm" });
  const m2 = sampleMove({
    id: "m2",
    courseName: "MATH 2050",
    assignmentName: "Lab 2",
    to: { dueDate: "2026-11-12", dueTime: "23:59" },
    copy: { id: "copy-2", weight: 10 },
  });

  const baseResult: ExtractionResult = {
    processedFiles: 1,
    totalAssessments: 3,
    alreadyThere: 4,
    datesToCheck: 1,
    courseBreakdown: [
      { courseName: "cis 3760", assessmentCount: 1 },
      { courseName: "MATH 2050", assessmentCount: 2 },
    ],
    moves: [m1, m2],
  };

  it("counts a moved one as already there, not as added", () => {
    const answered = answeredResult(baseResult, new Set(["m1"]));

    expect(answered.totalAssessments).toBe(2);
    expect(answered.alreadyThere).toBe(5);
    expect(answered.courseBreakdown).toEqual([{ courseName: "MATH 2050", assessmentCount: 2 }]);
    expect(answered.movesAnswer).toEqual({ moved: [m1], notMoved: [m2] });
    expect(didMove(answered)).toBe(true);
  });

  it("changes no count when both dates are kept, or when nothing could be moved", () => {
    const kept = answeredResult(baseResult, "kept");
    expect(kept.totalAssessments).toBe(3);
    expect(kept.alreadyThere).toBe(4);
    expect(kept.courseBreakdown).toEqual(baseResult.courseBreakdown);
    expect(kept.movesAnswer).toBe("kept");
    expect(didMove(kept)).toBe(false);

    const noneMoved = answeredResult(baseResult, new Set());
    expect(noneMoved.totalAssessments).toBe(3);
    expect(noneMoved.alreadyThere).toBe(4);
    expect(noneMoved.courseBreakdown).toEqual(baseResult.courseBreakdown);
    expect(noneMoved.movesAnswer).toEqual({ moved: [], notMoved: [m1, m2] });
    expect(didMove(noneMoved)).toBe(false);
  });

  it("says the day it is now due where the student is", () => {
    const now = new Date(2026, 9, 15, 12, 0);
    const said = movesAnswerText({ moved: [m1], notMoved: [] }, [m1], now, "America/Toronto");
    // 11:59 PM in Toronto on the 9th is the 10th in India
    const day = process.env.TZ === "America/Toronto" ? "2026-11-09" : "2026-11-10";
    expect(said).toContain(formatDue(day, null, now));
  });

  it("describes each answer clearly", () => {
    const now = new Date(2026, 9, 15, 12, 0);
    const nov9 = formatDue("2026-11-09", null, now);

    const oneMoved = movesAnswerText({ moved: [m1], notMoved: [] }, [m1], now);
    expect(oneMoved).toContain("Midterm");
    expect(oneMoved).toContain(nov9);

    const manyMoved = movesAnswerText({ moved: [m1, m2], notMoved: [] }, [m1, m2], now);
    expect(manyMoved).toContain("2 assessments");
    expect(manyMoved).toContain("moved");

    const oneKept = movesAnswerText("kept", [m1], now);
    expect(oneKept).toContain("Midterm");
    expect(oneKept).toContain("both dates");

    const manyKept = movesAnswerText("kept", [m1, m2], now);
    expect(manyKept).toContain("2");
    expect(manyKept).toContain("both dates");

    const oneNotMoved = movesAnswerText({ moved: [], notMoved: [m1] }, [m1], now);
    expect(oneNotMoved).toContain("Midterm");
    expect(oneNotMoved).toContain("changed or deleted");

    const manyNotMoved = movesAnswerText({ moved: [], notMoved: [m1, m2] }, [m1, m2], now);
    expect(manyNotMoved).toContain("Midterm");
    expect(manyNotMoved).toContain("Lab 2");
    expect(manyNotMoved).toContain("changed or deleted");

    const mixed = movesAnswerText({ moved: [m1], notMoved: [m2] }, [m1, m2], now);
    expect(mixed).toContain(nov9);
    expect(mixed).toContain("Lab 2");
    expect(mixed).toContain("changed or deleted");
  });

  const u1 = sampleMove({
    id: "u1",
    assignmentName: "Final exam",
    from: { dueDate: null, dueTime: "23:59" },
    to: { dueDate: "2026-12-12", dueTime: "19:00" },
  });

  it("asks whether it moved, or whether to use the outline's date", () => {
    const moved = movesQuestion([m1]);
    expect(moved.question).toContain("Midterm");
    expect(moved.question).toContain("move");

    const dated = movesQuestion([u1]);
    expect(dated.question).toContain("Final exam");
    expect(dated.question).toContain("outline's date");
    expect(dated.question).not.toContain("move");

    const mix = movesQuestion([m1, u1]);
    expect(mix.question).toContain("2 assessments");
    expect(mix.question).toContain("outline's dates");

    for (const text of [moved, dated, mix, movesQuestion([m1, m2])]) {
      expect(text.explanation.toLowerCase()).toContain("weight");
    }
  });

  it("describes each answer about an undated one", () => {
    const now = new Date(2026, 9, 15, 12, 0);

    const kept = movesAnswerText("kept", [u1], now);
    expect(kept).toContain("Final exam");
    expect(kept).toContain("twice");

    const oneDone = movesAnswerText({ moved: [u1], notMoved: [] }, [u1], now);
    expect(oneDone).toContain("Final exam");
    expect(oneDone).toContain(formatDue("2026-12-12", null, now));

    const mixDone = movesAnswerText({ moved: [m1, u1], notMoved: [] }, [m1, u1], now);
    expect(mixDone).toContain("2 assessments");
    expect(mixDone).toContain("outline's dates");

    const notDone = movesAnswerText({ moved: [], notMoved: [u1] }, [u1], now);
    expect(notDone).toContain("Final exam");
    expect(notDone).toContain("changed or deleted");
  });
});

describe("moveCheckData", () => {
  const saved = [
    savedDoc("a1", "Assignment 1", "2026-10-20"),
    savedDoc("m1", "Midterm", "2026-11-02"),
    savedDoc("q1", "Quiz", "2026-10-22"),
    savedDoc("f1", "Final exam", UPLOAD_DAY, { needsReview: true }),
  ];

  it("keeps only the saved ones with a name the outline has", () => {
    const outline = saveOutline(saved, [found("Midterm", "2026-11-09")]);
    expect(moveCheckData(outline)).toEqual({ ...outline, semester: [saved[1]] });
  });

  it.each([
    ["a move", [[found("Midterm", "2026-11-09")]]],
    ["a repeated name", [[found("Quiz", "2026-10-29"), found("Quiz", "2026-11-05")]]],
    [
      "two outlines that disagree",
      [[found("Midterm", "2026-11-09")], [found("Midterm", "2026-11-16")]],
    ],
    ["a saved one with no date", [[found("Final exam", "2026-12-12")]]],
  ])("leaves %s as it was", (_, uploads) => {
    const outlines = uploads.map((items, index) => saveOutline(saved, items, `copy${index}`));
    expect(movedAssessments(outlines.map(moveCheckData))).toEqual(movedAssessments(outlines));
  });
});
