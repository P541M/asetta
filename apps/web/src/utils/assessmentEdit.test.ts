import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import type { Assessment } from "@/types/assessment";
import {
  checkEdit,
  editChanges,
  editValues,
  emptyValues,
  hasUnsavedAdd,
  hasUnsavedEdit,
  withoutErrors,
  type EditValues,
} from "./assessmentEdit";

const assessment = makeAssessment({ assignmentName: "Midterm", courseName: "CIS 3760" });
const check = (edits: Partial<EditValues>, original = assessment, courses = ["PSYC 1000"]) =>
  checkEdit({ ...editValues(original), ...edits }, original, courses);

describe("checkEdit", () => {
  it("saves only what the form edits, so the rules accept the write", () => {
    expect(check({})).toEqual({
      fields: {
        assignmentName: "Midterm",
        courseName: "CIS 3760",
        dueDate: "2026-10-15",
        dueTime: "23:59",
        weight: 10,
        isBonus: false,
        status: "Not started",
      },
    });
  });

  it("carries ticking and unticking Bonus through", () => {
    expect(check({ isBonus: true })).toMatchObject({ fields: { isBonus: true } });
    const bonusRow = makeAssessment({ isBonus: true });
    expect(check({ isBonus: false }, bonusRow)).toMatchObject({ fields: { isBonus: false } });
  });

  it("trims the name and turns another spelling of a course into that course", () => {
    expect(check({ assignmentName: "  Final ", courseName: "psyc1000" })).toMatchObject({
      fields: { assignmentName: "Final", courseName: "PSYC 1000" },
    });
  });

  it("keeps an untouched course name as it is, even beside one spelled almost the same", () => {
    const original = makeAssessment({ courseName: "psyc 1000" });
    expect(check({}, original)).toMatchObject({ fields: { courseName: "psyc 1000" } });
  });

  it.each([
    ["", 0],
    ["12.5", 12.5],
    ["12,5", 12.5],
    ["12,5%", 12.5],
    [" 40 ", 40],
    ["0", 0],
    ["100", 100],
  ])("reads the weight %j as %d", (weight, saved) => {
    expect(check({ weight })).toMatchObject({ fields: { weight: saved } });
  });

  it.each(["abc", "12abc", "1/4", "-5", "101", "100,5", "1e400"])(
    "refuses the weight %j",
    (weight) => {
      expect(check({ weight })).toEqual({ errors: { weight: "Enter a weight from 0 to 100" } });
    },
  );

  it("lets an older weight over 100 stay while something else is edited", () => {
    const original = makeAssessment({ weight: 150 });
    expect(check({ assignmentName: "Final" }, original)).toMatchObject({ fields: { weight: 150 } });
  });

  it("names every field that can't be saved", () => {
    expect(
      check({ assignmentName: " ", courseName: "", dueDate: "", dueTime: "", weight: "x" }),
    ).toEqual({
      errors: {
        assignmentName: "Enter a name",
        courseName: "Enter a course name",
        dueDate: "Pick a date",
        dueTime: "Pick a time",
        weight: "Enter a weight from 0 to 100",
      },
    });
  });

  it.each(["0026-01-15", "1999-12-31", "2100-01-01", "202703-03-25"])(
    "refuses a due date outside 2000 to 2099 (%j)",
    (dueDate) => {
      expect(check({ dueDate })).toEqual({
        errors: { dueDate: "Enter a year from 2000 to 2099" },
      });
    },
  );

  describe("a flagged assessment", () => {
    const flagged = makeAssessment({
      assignmentName: "Final",
      courseName: "CIS 3760",
      needsReview: true,
      dateAsWritten: "TBA (exam period)",
    });

    it("opens with an empty due date", () => {
      expect(editValues(flagged).dueDate).toBe("");
    });

    it("omits dueDate when another field is saved with the date still empty", () => {
      const result = check({ weight: "35" }, flagged);
      expect(result).toEqual({
        fields: {
          assignmentName: "Final",
          courseName: "CIS 3760",
          dueTime: "23:59",
          weight: 35,
          isBonus: false,
          status: "Not started",
        },
      });
      if ("fields" in result) expect(result.fields).not.toHaveProperty("dueDate");
    });

    it("returns dueDate when the student chooses one", () => {
      expect(check({ dueDate: "2026-12-12" }, flagged)).toMatchObject({
        fields: { dueDate: "2026-12-12" },
      });
    });

    it("refuses a half-typed date rather than dropping it silently", () => {
      const result = checkEdit(editValues(flagged), flagged, [], true);
      expect(result).toEqual({ errors: { dueDate: "Finish the date, or clear it" } });
      expect(checkEdit({ ...editValues(assessment), dueDate: "" }, assessment, [], true)).toEqual({
        errors: { dueDate: "Pick a date" },
      });
    });
  });
});

describe("editChanges", () => {
  /** What the form saves when `edits` are typed into the one that opened on `opened`. */
  const save = (
    edits: Partial<EditValues>,
    opened: Assessment = assessment,
    courses = ["PSYC 1000"],
  ) => {
    const result = check(edits, opened, courses);
    if ("errors" in result) throw new Error(JSON.stringify(result.errors));
    return editChanges(result.fields, opened);
  };

  it("writes only the name, so a status or best-of group changed meanwhile stays", () => {
    expect(save({ assignmentName: "Midterm exam" })).toEqual({
      set: { assignmentName: "Midterm exam" },
      remove: [],
    });
  });

  it("writes nothing when nothing changed", () => {
    expect(save({})).toBeNull();
    expect(save({}, makeAssessment({ isBonus: true }))).toBeNull();
    expect(save({}, makeAssessment({ weight: 150 }))).toBeNull();
    expect(save({}, makeAssessment({ courseName: "psyc 1000" }))).toBeNull();
    expect(save({}, makeAssessment({ assignmentName: " Midterm " }))).toBeNull();
  });

  it.each<[string, Partial<EditValues>]>([
    ["the same weight", { weight: "10" }],
    ["the same weight written another way", { weight: "10,0%" }],
    ["spaces around the name", { assignmentName: " Midterm " }],
    ["its own course spelled another way", { courseName: "cis3760" }],
  ])("writes nothing for %s", (_, edits) => {
    expect(save(edits, assessment, ["CIS 3760"])).toBeNull();
  });

  it.each<[Partial<EditValues>, object]>([
    [{ status: "Submitted" }, { status: "Submitted" }],
    [{ dueTime: "17:00" }, { dueTime: "17:00" }],
    [{ weight: "12,5" }, { weight: 12.5 }],
    [{ weight: "" }, { weight: 0 }],
    [{ courseName: "psyc1000" }, { courseName: "PSYC 1000" }],
  ])("writes only what %j changed", (edits, set) => {
    expect(save(edits)).toEqual({ set, remove: [] });
  });

  it("sets isBonus and removes bestOf when bonus is turned on", () => {
    expect(save({ isBonus: true })).toEqual({ set: { isBonus: true }, remove: ["bestOf"] });
  });

  it("removes only isBonus when bonus is turned off", () => {
    expect(save({ isBonus: false }, makeAssessment({ isBonus: true }))).toEqual({
      set: {},
      remove: ["isBonus"],
    });
  });

  it("clears the review flag and wording when a due date is chosen, even the day stored", () => {
    const flagged = makeAssessment({ needsReview: true, dateAsWritten: "TBA" });
    for (const dueDate of ["2026-12-12", flagged.dueDate]) {
      expect(save({ dueDate }, flagged)).toEqual({
        set: { dueDate },
        remove: ["needsReview", "dateAsWritten"],
      });
    }
  });

  it("leaves a flagged date alone when it is left unset", () => {
    const flagged = makeAssessment({ needsReview: true, dateAsWritten: "TBA" });
    expect(save({ weight: "35" }, flagged)).toEqual({ set: { weight: 35 }, remove: [] });
    expect(save({}, flagged)).toBeNull();
  });
});

describe("a new assessment", () => {
  const typed = { assignmentName: "Quiz 1", courseName: "psyc1000" };

  it("is due at the end of its day, not started, with no weight until one is typed", () => {
    expect(checkEdit({ ...emptyValues("2026-12-20"), ...typed }, null, ["PSYC 1000"])).toEqual({
      fields: {
        assignmentName: "Quiz 1",
        courseName: "PSYC 1000",
        dueDate: "2026-12-20",
        dueTime: "23:59",
        weight: 0,
        isBonus: false,
        status: "Not started",
      },
    });
  });

  it("needs a name and a course", () => {
    expect(checkEdit(emptyValues("2026-12-20"), null, [])).toEqual({
      errors: { assignmentName: "Enter a name", courseName: "Enter a course name" },
    });
  });
});

it("withoutErrors drops only the errors of the fields being fixed", () => {
  const errors = { assignmentName: "Enter a name", weight: "Enter a weight from 0 to 100" };
  expect(withoutErrors(errors, { weight: "12" })).toEqual({ assignmentName: "Enter a name" });
});

describe("unsaved change detection", () => {
  it("detects unsaved input in the add form and clears when reverted or reset", () => {
    const initial = emptyValues("2026-10-15");
    expect(hasUnsavedAdd(initial, "2026-10-15")).toBe(false);

    const typed = { ...initial, assignmentName: "Lab 1" };
    expect(hasUnsavedAdd(typed, "2026-10-15")).toBe(true);
    expect(hasUnsavedAdd({ ...initial, weight: "12." }, "2026-10-15")).toBe(true);
    expect(hasUnsavedAdd({ ...initial, isBonus: true }, "2026-10-15")).toBe(true);
    expect(hasUnsavedAdd({ ...initial, dueTime: "17:00" }, "2026-10-15")).toBe(true);
    expect(hasUnsavedAdd({ ...initial, status: "In progress" }, "2026-10-15")).toBe(true);

    expect(hasUnsavedAdd({ ...typed, assignmentName: "" }, "2026-10-15")).toBe(false);
    expect(hasUnsavedAdd(emptyValues(""), "")).toBe(false);
    expect(hasUnsavedAdd({ ...emptyValues(""), dueDate: "2026-10-15" }, "")).toBe(true);
  });

  it("detects unsaved edits in the edit form and clears when reverted", () => {
    const initial = editValues(assessment);
    expect(hasUnsavedEdit(initial, assessment)).toBe(false);

    expect(hasUnsavedEdit({ ...initial, assignmentName: "Midterm " }, assessment)).toBe(true);
    expect(hasUnsavedEdit({ ...initial, courseName: "cis3760" }, assessment)).toBe(true);
    expect(hasUnsavedEdit({ ...initial, weight: "abc" }, assessment)).toBe(true);
    expect(hasUnsavedEdit({ ...initial, isBonus: true }, assessment)).toBe(true);
    expect(hasUnsavedEdit({ ...initial, status: "Submitted" }, assessment)).toBe(true);
    expect(hasUnsavedEdit(initial, assessment)).toBe(false);

    const flagged = makeAssessment({ needsReview: true, dateAsWritten: "TBA" });
    const flaggedInitial = editValues(flagged);
    expect(hasUnsavedEdit(flaggedInitial, flagged)).toBe(false);
    expect(hasUnsavedEdit({ ...flaggedInitial, dueDate: "2026-12-12" }, flagged)).toBe(true);
  });
});

describe("an assessment with the moment made on read", () => {
  const read = makeAssessment({ dueAt: new Date(Date.UTC(2026, 9, 16, 3, 59)) });

  it("never writes it", () => {
    const result = checkEdit({ ...editValues(read), dueTime: "17:00" }, read, []);
    if ("errors" in result) throw new Error(JSON.stringify(result.errors));
    expect(result.fields).not.toHaveProperty("dueAt");
    expect(editChanges(result.fields, read)).toEqual({ set: { dueTime: "17:00" }, remove: [] });
  });
});
