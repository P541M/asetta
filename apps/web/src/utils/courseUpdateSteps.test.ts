import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import type { PlannedEdit } from "./courseUpdate";
import {
  editStep,
  removeStep,
  undoAddStep,
  undoChangeStep,
  type ChangedDoc,
} from "./courseUpdateSteps";

const edit: PlannedEdit = {
  id: "m",
  assignmentName: "Midterm",
  date: {
    from: { dueDate: "2026-11-02", dueTime: "18:00" },
    to: { dueDate: "2026-11-09", dueTime: "18:00" },
    words: "",
    isCounted: false,
  },
  weight: { from: 15, to: 20, words: "" },
};
const before = { dueDate: "2026-11-02", dueTime: "18:00", weight: 15, status: "Not started" };
const after = { ...before, dueDate: "2026-11-09", weight: 20 };

describe("editStep", () => {
  it("writes over the doc as reviewed, keeping a mark or note added since", () => {
    expect(editStep(edit, { ...before, mark: 70, notes: "<p>x</p>" }, undefined)).toBe("write");
  });

  it("is done only when an earlier try read the doc", () => {
    expect(editStep(edit, after, before)).toBe("done");
    expect(editStep(edit, after, undefined)).toBe("changed");
  });

  it.each([
    ["a new date", { dueDate: "2026-11-03" }],
    ["a new time", { dueTime: "19:00" }],
    ["a new weight", { weight: 16 }],
    ["a date taken away", { needsReview: true }],
  ])("leaves one with %s", (_label, since) => {
    expect(editStep(edit, { ...before, ...since }, undefined)).toBe("changed");
  });

  it("leaves a deleted one", () => {
    expect(editStep(edit, undefined, before)).toBe("changed");
  });

  it("writes a first date only while there is none", () => {
    const first: PlannedEdit = {
      ...edit,
      weight: undefined,
      date: { ...edit.date!, from: { dueDate: null, dueTime: "23:59" } },
    };
    expect(editStep(first, { dueDate: "2026-10-01", needsReview: true }, undefined)).toBe("write");
    expect(editStep(first, { dueDate: "2026-12-01" }, undefined)).toBe("changed");
  });
});

describe("removeStep", () => {
  const doc = {
    courseName: "CIS 3760",
    assignmentName: "Lab",
    dueDate: "2026-10-05",
    dueTime: "23:59",
    weight: 5,
    status: "Not started",
  };
  const reviewed = makeAssessment({
    id: "l",
    assignmentName: "Lab",
    dueDate: "2026-10-05",
    weight: 5,
    notes: "",
    needsReview: false,
  });

  it("removes the one reviewed, and is done only after a try that read it", () => {
    expect(removeStep(reviewed, doc, undefined)).toBe("write");
    expect(removeStep(reviewed, undefined, doc)).toBe("done");
    expect(removeStep(reviewed, undefined, undefined)).toBe("changed");
  });

  it.each([
    ["mark", { mark: 80 }],
    ["note", { notes: "<p>x</p>" }],
    ["status", { status: "Submitted" }],
    ["name", { assignmentName: "Lab 1" }],
    ["date", { dueDate: "2026-10-06" }],
    ["weight", { weight: 6 }],
  ])("leaves one with a new %s", (_label, since) => {
    expect(removeStep(reviewed, { ...doc, ...since }, undefined)).toBe("changed");
  });
});

const changed: ChangedDoc = {
  id: "m",
  assignmentName: "Midterm",
  replacementId: "r",
  before,
  date: { dueDate: "2026-11-09" },
  weight: 20,
};

describe("undoChangeStep", () => {
  it("puts both back", () => {
    expect(undoChangeStep(changed, after, false)).toEqual({
      kind: "update",
      fields: { dueDate: "2026-11-02", weight: 15 },
      isLeft: false,
    });
  });

  it("keeps what the student changed since", () => {
    expect(undoChangeStep(changed, { ...after, dueDate: "2026-11-30" }, false)).toEqual({
      kind: "update",
      fields: { weight: 15 },
      isLeft: true,
    });
  });

  it("has nothing to do when it is already back", () => {
    expect(undoChangeStep(changed, before, false)).toEqual({ kind: "none", isLeft: false });
  });

  it("is fine with a missing doc only when the replacement is there", () => {
    expect(undoChangeStep(changed, undefined, true)).toEqual({ kind: "none", isLeft: false });
    expect(undoChangeStep(changed, undefined, false)).toEqual({ kind: "none", isLeft: true });
  });

  it("creates a first date's doc again, flagged, with what is on it now", () => {
    const flagged = { dueDate: "2026-10-01", needsReview: true, dateAsWritten: "TBA" };
    const step = undoChangeStep(
      { ...changed, before: flagged, weight: undefined },
      { dueDate: "2026-11-09", mark: 70, notes: "<p>x</p>", sourceFile: "a.pdf" },
      false,
    );
    expect(step).toEqual({
      kind: "replace",
      isLeft: false,
      data: {
        dueDate: "2026-10-01",
        mark: 70,
        notes: "<p>x</p>",
        needsReview: true,
        dateAsWritten: "TBA",
      },
    });
  });

  it("removes a field the doc didn't have", () => {
    const step = undoChangeStep({ ...changed, before: { dueDate: "2026-11-02" } }, after, false);
    expect(step).toMatchObject({ kind: "update", fields: { weight: undefined } });
  });
});

describe("undoAddStep", () => {
  const added = {
    courseName: "CIS 3760",
    assignmentName: "Essay",
    dueDate: "2026-11-20",
    dueTime: "23:59",
    weight: 5,
    status: "Not started" as const,
  };

  it("deletes an untouched one", () => {
    expect(undoAddStep(added, { ...added, createdAt: new Date() })).toBe("delete");
    expect(undoAddStep(added, undefined)).toBe("gone");
  });

  it.each([
    { updatedAt: new Date() },
    { mark: 50 },
    { notes: "<p>x</p>" },
    { status: "Submitted" },
    { weight: 6 },
    { dueDate: "2026-11-21" },
  ])("leaves one touched by %j", (since) => {
    expect(undoAddStep(added, { ...added, ...since })).toBe("left");
  });
});
