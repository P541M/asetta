import { describe, expect, it } from "vitest";
import { datesToCheckText, daysUntilLabel, outlineDateText, urgencyTextClass } from "./urgency";

describe("daysUntilLabel", () => {
  it.each([
    [-3, "Overdue"],
    [-1, "Overdue"],
    [0, "Due today"],
    [1, "Due tomorrow"],
    [2, "2 days left"],
    [30, "30 days left"],
  ])("labels %i days as %j", (days, label) => {
    expect(daysUntilLabel(days)).toBe(label);
  });
});

describe("urgency thresholds", () => {
  it.each([
    [-1, "text-destructive"],
    [0, "text-destructive"],
    [3, "text-destructive"],
    [4, "text-warning"],
    [7, "text-warning"],
    [8, "text-foreground"],
  ])("tints %i days with %s", (days, textClass) => {
    expect(urgencyTextClass(days)).toBe(textClass);
  });
});

describe("datesToCheckText", () => {
  it("uses singular and plural wording", () => {
    expect(datesToCheckText(1)).toContain("1 due date needs");
    expect(datesToCheckText(3)).toContain("3 due dates need");
  });
});

describe("outlineDateText", () => {
  it("shows the outline wording when present", () => {
    const text = outlineDateText({ dateAsWritten: "TBA (exam period)" });
    expect(text).toContain("Outline says");
    expect(text).toContain("TBA (exam period)");
  });

  it("says when the outline gave no date", () => {
    expect(outlineDateText({ dateAsWritten: "" })).toContain("no date");
  });

  it("falls back when the doc has no dateAsWritten field", () => {
    expect(outlineDateText({})).toContain("No due date");
  });
});
