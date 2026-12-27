import { describe, expect, it } from "vitest";
import { makeAnswer, makeFound } from "@/test/courseUpdate";
import { updateLines } from "./courseUpdate";
import {
  addText,
  changesMade,
  leftOutText,
  madeText,
  nothingToReview,
  undoneExceptText,
} from "./courseUpdateText";
import { formatDue } from "./dateUtils";

const empty = updateLines([], makeAnswer(), {});
const title = (answer = makeAnswer(), lines = empty) =>
  nothingToReview(lines, answer, "BIOL 1090")?.title;

describe("nothingToReview", () => {
  it("says why there is nothing", () => {
    expect(title(makeAnswer({ source: "message" }))).toBe("No changes found");
    expect(title()).toContain("No assessments");
    expect(title(makeAnswer({ leftOut: ["ECON 1050"] }))).toContain("Another course");
    expect(title(makeAnswer({ found: [makeFound()] }))).toContain("Nothing is different");
  });

  it("is null when there is something to look over", () => {
    const answer = makeAnswer({ found: [makeFound()] });
    expect(title(answer, updateLines([], answer, {}))).toBeUndefined();
  });

  it("says when some weren't found", () => {
    const answer = makeAnswer({ found: [makeFound()] });
    const text = nothingToReview({ ...empty, mayMissSome: true }, answer, "BIOL 1090")?.text;
    expect(text?.join(" ")).toContain("weren't found");
  });
});

describe("update text", () => {
  const added = {
    courseName: "CIS 3760",
    assignmentName: "Essay",
    dueDate: "2026-11-20",
    dueTime: "23:59",
    weight: 10,
    status: "Not started" as const,
  };
  const now = new Date(2026, 9, 1);

  it("says what adding would add, with no date or weight left out", () => {
    expect(addText(added, now)).toContain("10%");
    expect(addText({ ...added, needsReview: true, weight: 0 }, now)).toBe(
      "Add it, with no due date yet",
    );
  });

  it("says when added work is due where the student is", () => {
    const said = addText(added, now, "America/Toronto");
    // 11:59 PM in Toronto on the 20th is the 21st in India
    const isAtSchool = process.env.TZ === "America/Toronto";
    expect(said.includes(formatDue("2026-11-20", "23:59", now))).toBe(isAtSchool);
    expect(said.includes("GMT+5:30")).toBe(!isAtSchool);
  });

  it("counts each part that was written", () => {
    const undo = {
      changed: [
        {
          id: "m",
          assignmentName: "Midterm",
          replacementId: "r",
          before: {},
          date: { dueDate: "2026-11-09" },
          weight: 0,
        },
      ],
      added: [{ id: "e", data: added }],
      deleted: [],
    };
    expect(changesMade(undo)).toBe(3);
    expect(madeText(1, "BIOL 1090")).toBe("Made 1 change to BIOL 1090");
  });

  it("names one left out, and counts more", () => {
    expect(undoneExceptText(["Midterm"])).toContain("Midterm");
    expect(undoneExceptText(["a", "b"])).toContain("2 assessments");
    expect(leftOutText(["ECON 1050", "CIS 2750"], "BIOL 1090")).toContain("ECON 1050 and CIS 2750");
  });
});
