import { describe, expect, it } from "vitest";
import { isDashboardLoading } from "./dashboardLoading";

const ALL_IN = { semesters: false, assessments: false, coursePreferences: false };

describe("isDashboardLoading", () => {
  it("counts semesters that aren't in yet as loading, though nothing else is being read", () => {
    expect(isDashboardLoading({ ...ALL_IN, semesters: true })).toBe(true);
  });

  it("waits for the open semester's assessments and course preferences", () => {
    expect(isDashboardLoading({ ...ALL_IN, assessments: true })).toBe(true);
    expect(isDashboardLoading({ ...ALL_IN, coursePreferences: true })).toBe(true);
  });

  it("is done once every read is in, also for a student with no semester to read", () => {
    expect(isDashboardLoading(ALL_IN)).toBe(false);
  });
});
