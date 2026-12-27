import { describe, expect, it } from "vitest";
import { MAX_FOUND } from "./constants";
import { EXAMPLE_OUTLINE, EXAMPLE_ROWS } from "./prompt";
import { messageAnswer, outlineAnswer } from "./readUpdate";
import { EXAMPLE_CHANGES, EXAMPLE_MESSAGE } from "./updatePrompt";

const LOCAL_DATE = "2026-10-01";

const ids = () => {
  let next = 0;
  return () => `id-${++next}`;
};

const message = (rows: object[], text = EXAMPLE_MESSAGE) =>
  messageAnswer(JSON.stringify(rows), text, LOCAL_DATE, ids());

const row = (rest: object) => ({
  assignmentName: "Midterm",
  source: "The midterm moves",
  isNew: false,
  dateAsWritten: "",
  dueDate: "",
  dateShift: "",
  dueTime: "",
  weight: "",
  ...rest,
});

describe("messageAnswer", () => {
  it("keeps the example's four rows, each with its words", () => {
    const { found, isWhole } = message(EXAMPLE_CHANGES);
    expect(found).toMatchObject([
      { assignmentName: "Midterm", dueDate: "2026-10-23", dueTime: "18:00", weight: null },
      { assignmentName: "Assignment 2", dueDate: null, weight: 20 },
      { assignmentName: "Lab 4", shift: { days: 7 }, dateAsWritten: "a week" },
      { assignmentName: "Quiz (bonus)", isNew: true, isBonus: true, weight: 2 },
    ]);
    expect(found.map(({ words }) => words.date)).toEqual(
      EXAMPLE_CHANGES.map(({ source }) => source),
    );
    expect(isWhole).toBe(false);
  });

  it.each([
    ["tomorrow", "2026-10-02"],
    ["03/04", "2026-03-04"],
    ["next Friday", "2026-10-09"],
  ])("takes no date from %j, whatever it was converted to", (dateAsWritten, dueDate) => {
    const [found] = message([row({ dateAsWritten, dueDate })]).found;
    expect(found).toMatchObject({ dueDate: null, dateAsWritten });
  });

  it("drops a row whose words aren't in the message, or that changes nothing", () => {
    expect(message([row({ source: "The final is cancelled", weight: "0" })]).found).toEqual([]);
    expect(message([row({})]).found).toEqual([]);
    expect(message([row({ assignmentName: "", weight: "5" })]).found).toEqual([]);
  });

  it.each(["0", "7 days", "next monday", "later funday", 7])(
    "ignores the shift %j",
    (dateShift) => {
      expect(message([row({ dateShift, weight: "5" })]).found[0].shift).toBeNull();
    },
  );

  it("reads a shift to a weekday", () => {
    const [found] = message([row({ dateShift: "Later Friday" })]).found;
    expect(found.shift).toEqual({ weekday: 5, direction: "later" });
  });
});

const outlineRows = EXAMPLE_ROWS.map((item) => ({ ...item, dateSource: "", weightSource: "" }));

const outline = (
  rows: object[] = outlineRows,
  pages: (string | null)[] = [EXAMPLE_OUTLINE],
  course = "CIS 3760",
) => outlineAnswer(JSON.stringify(rows), pages, course, LOCAL_DATE, ids());

describe("outlineAnswer", () => {
  it("reads the upload's example whole", () => {
    const answer = outline();
    expect(answer).toMatchObject({ isWhole: true, otherCourse: null, leftOut: [] });
    expect(answer.found).toHaveLength(EXAMPLE_ROWS.length);
    expect(answer.found.find((item) => item.assignmentName === "Final exam")).toMatchObject({
      dueDate: null,
      dueTime: null,
      dateAsWritten: "TBA (exam period)",
    });
  });

  it("keeps the passages that are in the outline, and only those", () => {
    const [found] = outline([
      { ...outlineRows[8], dateSource: "Midterm exam, in class Oct 22", weightSource: "made up" },
    ]).found;
    expect(found.words).toEqual({ date: "Midterm exam, in class Oct 22", weight: "" });
  });

  it("isn't whole when a page is missing or the text was cut", () => {
    expect(outline(outlineRows, [EXAMPLE_OUTLINE, null]).isWhole).toBe(false);
    expect(outline(outlineRows, [EXAMPLE_OUTLINE, "x".repeat(200_000)]).isWhole).toBe(false);
  });

  it("isn't whole when a row is no use or has no name", () => {
    expect(outline([...outlineRows, "nonsense" as unknown as object]).isWhole).toBe(false);
    const nameless = outline([...outlineRows, { ...outlineRows[0], assignmentName: " " }]);
    expect(nameless.isWhole).toBe(false);
    expect(nameless.found).toHaveLength(EXAMPLE_ROWS.length);
  });

  it("isn't whole when rows were cut", () => {
    const many = Array.from({ length: MAX_FOUND + 1 }, (_, i) => ({
      ...outlineRows[0],
      assignmentName: `Lab ${i}`,
      bestOfGroup: "",
    }));
    const answer = outline(many);
    expect(answer.found).toHaveLength(MAX_FOUND);
    expect(answer.isWhole).toBe(false);
  });

  it("isn't whole when the weights fall short", () => {
    expect(outline(outlineRows.filter((item) => item.weight !== 30)).isWhole).toBe(false);
  });

  it("warns about another course, and isn't whole", () => {
    expect(outline(outlineRows, [EXAMPLE_OUTLINE], "BIOL 1090")).toMatchObject({
      otherCourse: "CIS 3760: Software Engineering",
      isWhole: false,
    });
  });

  it("compares only this course of several, and none when it isn't among them", () => {
    const two = [...outlineRows, { ...outlineRows[0], courseName: "ECON 1050" }];
    expect(outline(two)).toMatchObject({ leftOut: ["ECON 1050"], isWhole: false });
    expect(outline(two).found).toHaveLength(EXAMPLE_ROWS.length);
    const neither = outline(two, [EXAMPLE_OUTLINE], "BIOL 1090");
    expect(neither.found).toEqual([]);
    expect(neither.leftOut).toHaveLength(2);
  });
});
