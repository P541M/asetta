import { describe, expect, it } from "vitest";
import { restorableAssessment } from "./restoreAssessment";

describe("restorableAssessment", () => {
  const uploaded = {
    courseName: "CIS 3760",
    assignmentName: "Midterm exam",
    dueDate: "2026-12-24",
    dueTime: "23:59",
    weight: 25,
    status: "In progress",
    notes: "Chapters 1 to 4",
    mark: null,
    createdAt: new Date(2026, 9, 1),
    sourceFile: "outline.pdf",
  };

  it("keeps every field the student sees, as it was", () => {
    const seen: Partial<typeof uploaded> = { ...uploaded };
    delete seen.sourceFile;
    expect(restorableAssessment(uploaded)).toEqual(seen);
  });

  it("leaves out what only the server writes, and a stray ID", () => {
    const restored = restorableAssessment({ ...uploaded, id: "abc" });
    expect(restored).not.toHaveProperty("sourceFile");
    expect(restored).not.toHaveProperty("id");
  });

  it("keeps the review flag and date wording together, and leaves wording out without the flag", () => {
    expect(
      restorableAssessment({ ...uploaded, needsReview: true, dateAsWritten: "TBA (exam period)" }),
    ).toMatchObject({ needsReview: true, dateAsWritten: "TBA (exam period)" });
    expect(
      restorableAssessment({ ...uploaded, needsReview: true, dateAsWritten: "" }),
    ).toMatchObject({ needsReview: true, dateAsWritten: "" });
    expect(
      restorableAssessment({ ...uploaded, needsReview: false, dateAsWritten: "TBA" }),
    ).not.toHaveProperty("dateAsWritten");
    expect(restorableAssessment({ ...uploaded, dateAsWritten: "TBA" })).not.toHaveProperty(
      "dateAsWritten",
    );
    expect(restorableAssessment({ ...uploaded, needsReview: false })).not.toHaveProperty(
      "needsReview",
    );
  });

  it("keeps isBonus when it is set, and leaves it out when absent", () => {
    expect(restorableAssessment({ ...uploaded, isBonus: true })).toMatchObject({ isBonus: true });
    expect(restorableAssessment(uploaded)).not.toHaveProperty("isBonus");
  });

  it("keeps bestOf when it is set, and leaves it out when absent", () => {
    const bestOf = { group: "quizzes", count: 8 };
    expect(restorableAssessment({ ...uploaded, bestOf })).toMatchObject({ bestOf });
    expect(restorableAssessment(uploaded)).not.toHaveProperty("bestOf");
  });
});

describe("restorableAssessment with a school zone", () => {
  it("never writes back the moment made on read", () => {
    const restored = restorableAssessment({
      assignmentName: "Midterm exam",
      dueAt: new Date(Date.UTC(2026, 9, 16, 3, 59)),
    });
    expect(restored).not.toHaveProperty("dueAt");
  });
});
