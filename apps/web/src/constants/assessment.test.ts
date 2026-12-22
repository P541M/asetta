import { describe, expect, it } from "vitest";
import { isCompletedStatus, normalizeStatus } from "./assessment";

describe("normalizeStatus", () => {
  it("maps the two old statuses to Submitted", () => {
    expect(normalizeStatus("Completed")).toBe("Submitted");
    expect(normalizeStatus("Under Review")).toBe("Submitted");
  });

  it("leaves today's statuses alone", () => {
    expect(normalizeStatus("Not started")).toBe("Not started");
    expect(normalizeStatus("In progress")).toBe("In progress");
    expect(normalizeStatus("Submitted")).toBe("Submitted");
    expect(normalizeStatus("Missed")).toBe("Missed");
  });
});

describe("isCompletedStatus", () => {
  it("counts both old statuses as completed", () => {
    expect(isCompletedStatus("Completed")).toBe(true);
    expect(isCompletedStatus("Under Review")).toBe(true);
  });

  it("still treats open work as not completed", () => {
    expect(isCompletedStatus("Not started")).toBe(false);
    expect(isCompletedStatus("In progress")).toBe(false);
  });
});
