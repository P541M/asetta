import { describe, expect, it } from "vitest";
import { mergeCoursePreferences } from "./coursePreferences";

const BLUE = "#3B82F6";
const PINK = "#EC4899";

describe("mergeCoursePreferences", () => {
  it("keeps the existing course's values when both courses have them", () => {
    expect(
      mergeCoursePreferences({ color: BLUE, targetGrade: 90 }, { color: PINK, targetGrade: 70 }),
    ).toEqual({ color: BLUE, targetGrade: 90 });
  });

  it("keeps the existing course's values when only it has them", () => {
    expect(mergeCoursePreferences({ color: BLUE, targetGrade: 90 }, {})).toEqual({
      color: BLUE,
      targetGrade: 90,
    });
  });

  it.each([
    ["has no saved preferences", {}],
    ["doesn't exist", undefined],
  ])("takes the renamed course's values when the existing one %s", (_, existing) => {
    expect(mergeCoursePreferences(existing, { color: PINK, targetGrade: 70 })).toEqual({
      color: PINK,
      targetGrade: 70,
    });
  });

  it("is empty when neither course has values", () => {
    // Strict, because an undefined value would make Firestore refuse the write
    expect(mergeCoursePreferences({}, {})).toStrictEqual({});
    expect(mergeCoursePreferences(undefined, {})).toStrictEqual({});
  });

  it("fills in only the value the existing course lacks", () => {
    expect(mergeCoursePreferences({ color: BLUE }, { targetGrade: 70 })).toEqual({
      color: BLUE,
      targetGrade: 70,
    });
    expect(mergeCoursePreferences({ targetGrade: 90 }, { color: PINK })).toEqual({
      color: PINK,
      targetGrade: 90,
    });
    expect(mergeCoursePreferences({ color: BLUE }, { color: PINK, targetGrade: 70 })).toEqual({
      color: BLUE,
      targetGrade: 70,
    });
  });

  it("keeps an existing target of 0", () => {
    expect(mergeCoursePreferences({ targetGrade: 0 }, { targetGrade: 70 })).toEqual({
      targetGrade: 0,
    });
  });

  it("counts a malformed value as missing, on either side", () => {
    expect(
      mergeCoursePreferences(
        { color: "blue", targetGrade: "90" },
        { color: PINK, targetGrade: 70 },
      ),
    ).toEqual({ color: PINK, targetGrade: 70 });
    expect(mergeCoursePreferences({}, { color: "#12345", targetGrade: null })).toStrictEqual({});
  });

  it("writes colors in uppercase and drops keys the rules refuse", () => {
    expect(
      mergeCoursePreferences({ color: "#3b82f6", courseName: "CIS 2750" }, { id: "x" }),
    ).toStrictEqual({ color: BLUE });
  });
});
