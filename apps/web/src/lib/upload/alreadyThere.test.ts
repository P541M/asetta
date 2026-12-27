import { describe, expect, it } from "vitest";
import { alreadyThereText, newAssessments, uploadSummary } from "./alreadyThere";
import { normalizeExtractedAssessment } from "./normalize";

const UPLOAD_DAY = "2026-10-15";
const LATER_DAY = "2026-10-20";

/** An assessment as an upload saves it: no `dueDate` leaves it flagged, dated the upload day. */
const found = (
  assignmentName: string,
  dueDate?: string,
  { courseName = "CIS3760", localDate = UPLOAD_DAY, weight = 10 } = {},
) =>
  normalizeExtractedAssessment(
    { courseName, assignmentName, dueDate, weight },
    { fallbackCourseName: "", fallbackAssignmentName: "", localDate },
  );

const names = (assessments: { assignmentName: string }[]) =>
  assessments.map(({ assignmentName }) => assignmentName);

describe("newAssessments", () => {
  it("keeps everything for an empty semester", () => {
    const outline = [found("Assignment 1", "2026-10-20"), found("Final exam")];
    expect(newAssessments(outline, [])).toEqual(outline);
  });

  it("finds nothing new in the same outline, whatever was done to the saved ones", () => {
    const outline = [found("Assignment 1", "2026-10-20"), found("Midterm", "2026-11-02")];
    const saved = outline.map((assessment) => ({
      ...assessment,
      status: "Submitted",
      mark: 90,
      weight: 25,
      notes: "<p>Mine</p>",
    }));
    expect(newAssessments(outline, saved)).toEqual([]);
  });

  it("adds an assessment found on another date, which the result then asks about", () => {
    const saved = [found("Assignment 1", "2026-10-20"), found("Midterm", "2026-11-02")];
    const updated = [
      found("Assignment 1", "2026-10-20"),
      found("Midterm", "2026-11-09"),
      found("Assignment 2", "2026-11-20"),
    ];
    expect(names(newAssessments(updated, saved))).toEqual(["Midterm", "Assignment 2"]);
  });

  it("compares names without case or spacing, and courses without separators", () => {
    const saved = [found("Assignment 1", "2026-10-20", { courseName: "CIS*3760" })];
    expect(
      newAssessments([found("ASSIGNMENT  1", "2026-10-20", { courseName: "cis 3760" })], saved),
    ).toEqual([]);
  });

  it.each([
    ["another course", found("Lab 1.1", "2026-10-20", { courseName: "MATH1010" })],
    ["another date", found("Lab 1.1", "2026-10-27")],
    ["a name that differs in punctuation", found("Lab 11", "2026-10-20")],
  ])("keeps one with %s", (_label, assessment) => {
    expect(newAssessments([assessment], [found("Lab 1.1", "2026-10-20")])).toEqual([assessment]);
  });

  describe("repeats in one outline", () => {
    const quizzes = [
      found("Quiz", "2026-10-20", { weight: 2 }),
      found("Quiz", "2026-10-20", { weight: 3 }),
    ];

    it("keeps them all the first time and none the second", () => {
      expect(newAssessments(quizzes, [])).toEqual(quizzes);
      expect(newAssessments(quizzes, quizzes)).toEqual([]);
    });

    it("keeps as many as the semester is short of", () => {
      expect(newAssessments(quizzes, quizzes.slice(0, 1))).toHaveLength(1);
    });
  });

  describe("without a due date", () => {
    const laterUpload = found("Final exam", undefined, { localDate: LATER_DAY });

    it("is known on a later day, though its placeholder date differs", () => {
      expect(newAssessments([laterUpload], [found("Final exam")])).toEqual([]);
    });

    it("is known after the student gave it a date", () => {
      expect(newAssessments([laterUpload], [found("Final exam", "2026-12-12")])).toEqual([]);
    });

    it("keeps every repeat the first time and none on a later day", () => {
      const outline = [found("Quiz"), found("Quiz"), found("Quiz")];
      const later = outline.map(() => found("Quiz", undefined, { localDate: LATER_DAY }));
      expect(newAssessments(outline, [])).toHaveLength(3);
      expect(newAssessments(later, outline)).toEqual([]);
    });

    it("never takes the place of a dated one in the same outline", () => {
      const saved = [found("Quiz", "2026-10-20")];
      const outline = [found("Quiz"), found("Quiz", "2026-10-20")];
      expect(newAssessments(outline, saved)).toEqual([outline[0]]);
    });

    it("leaves a dated one to match the saved date before a flagged one", () => {
      const saved = [found("Quiz", "2026-10-20"), found("Quiz")];
      const outline = [found("Quiz"), found("Quiz", "2026-10-20")];
      expect(newAssessments(outline, saved)).toEqual([]);
    });

    it("doesn't hide the real date when an updated outline gives one", () => {
      const dated = found("Final exam", UPLOAD_DAY);
      expect(newAssessments([dated], [found("Final exam")])).toEqual([dated]);
    });
  });
});

describe("alreadyThereText", () => {
  it("is null when nothing was already there", () => {
    expect(alreadyThereText({ totalAssessments: 4 })).toBeNull();
    expect(alreadyThereText({ totalAssessments: 0, alreadyThere: 0 })).toBeNull();
  });

  it("says how many were already there", () => {
    expect(alreadyThereText({ totalAssessments: 4, alreadyThere: 3 })).toContain(
      "3 assessments were",
    );
    expect(alreadyThereText({ totalAssessments: 4, alreadyThere: 1 })).toContain(
      "1 assessment was",
    );
  });

  it("says why nothing was added", () => {
    for (const alreadyThere of [1, 12]) {
      const text = alreadyThereText({ totalAssessments: 0, alreadyThere });
      expect(text).toContain(`${alreadyThere} assessment`);
      expect(text).toContain("already in this semester");
      expect(text).toContain("nothing was added");
    }
  });
});

describe("uploadSummary", () => {
  it("says what was added and what was already there", () => {
    const text = uploadSummary({ processedFiles: 2, totalAssessments: 3, alreadyThere: 4 });
    expect(text).toContain("2 files");
    expect(text).toContain("3 assessments");
    expect(text).toContain("4 assessments were");
  });

  it("leaves out the added count when nothing was new", () => {
    const text = uploadSummary({ processedFiles: 1, totalAssessments: 0, alreadyThere: 5 });
    expect(text).toContain("1 file");
    expect(text).not.toContain("added 0");
    expect(text).toContain("nothing was added");
  });
});
