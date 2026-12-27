import { describe, expect, it } from "vitest";
import {
  isSemesterNameTaken,
  missingSemesterFallback,
  canOpenNewSemester,
  newSemesterPath,
  semesterListState,
} from "./semesterList";

describe("semesterListState", () => {
  it("keeps an empty cache list loading, then fails once out of reach", () => {
    expect(semesterListState({ ids: [], isUnconfirmed: true, isOutOfReach: false })).toBe(
      "loading",
    );
    expect(semesterListState({ ids: [], isUnconfirmed: true, isOutOfReach: true })).toBe("failed");
  });

  it("is ready when the server confirms an empty list", () => {
    expect(semesterListState({ ids: [], isUnconfirmed: false, isOutOfReach: false })).toBe("ready");
  });

  it("keeps a list missing the URL's semester loading, then ready out of reach", () => {
    expect(
      semesterListState({
        ids: ["fall"],
        isUnconfirmed: true,
        isOutOfReach: false,
        urlSemesterId: "winter",
      }),
    ).toBe("loading");
    expect(
      semesterListState({
        ids: ["fall"],
        isUnconfirmed: true,
        isOutOfReach: true,
        urlSemesterId: "winter",
      }),
    ).toBe("ready");
  });

  it("is ready at once when the list already holds the URL's semester or none is named", () => {
    expect(
      semesterListState({
        ids: ["fall", "winter"],
        isUnconfirmed: true,
        isOutOfReach: false,
        urlSemesterId: "winter",
      }),
    ).toBe("ready");
    expect(semesterListState({ ids: ["fall"], isUnconfirmed: true, isOutOfReach: false })).toBe(
      "ready",
    );
  });
});

describe("newSemesterPath", () => {
  it("stays on the Add tab when adding a semester from Add", () => {
    expect(newSemesterPath("fall", "add")).toBe("/dashboard/fall/add");
  });

  it.each(["overview", "assessments", "courses", "calendar"] as const)(
    "opens Overview when adding a semester from %s",
    (tab) => {
      expect(newSemesterPath("fall", tab)).toBe("/dashboard/fall/overview");
    },
  );
});

describe("canOpenNewSemester", () => {
  it("opens a semester the server has", () => {
    expect(canOpenNewSemester({ isWaiting: false, isOnline: true })).toBe(true);
  });

  it("stays while only the device has it, even when the browser says it is online", () => {
    expect(canOpenNewSemester({ isWaiting: true, isOnline: true })).toBe(false);
  });

  it("stays when the connection is lost after the server took it", () => {
    expect(canOpenNewSemester({ isWaiting: false, isOnline: false })).toBe(false);
  });

  it("stays offline", () => {
    expect(canOpenNewSemester({ isWaiting: true, isOnline: false })).toBe(false);
  });
});

describe("isSemesterNameTaken", () => {
  const semesters = [
    { id: "fall", name: "Fall 2026" },
    { id: "winter", name: "Winter 2027" },
  ];

  it("matches regardless of case", () => {
    expect(isSemesterNameTaken(semesters, "fall 2026")).toBe(true);
  });

  it("ignores spaces around the new name", () => {
    expect(isSemesterNameTaken(semesters, "  Fall 2026  ")).toBe(true);
  });

  it("is false when no semester has the name", () => {
    expect(isSemesterNameTaken(semesters, "Summer 2027")).toBe(false);
  });

  it("excludes the semester being renamed", () => {
    expect(isSemesterNameTaken(semesters, "FALL 2026", "fall")).toBe(false);
    expect(isSemesterNameTaken(semesters, "Winter 2027", "fall")).toBe(true);
  });

  it("skips a semester whose stored name is missing or not a string", () => {
    expect(
      isSemesterNameTaken(
        [{ id: "a" }, { id: "b", name: null }, { id: "c", name: 2026 }],
        "Fall 2026",
      ),
    ).toBe(false);
  });
});

describe("missingSemesterFallback", () => {
  const semesters = [
    { id: "winter", name: "Winter 2026", createdAt: new Date(2026, 0, 5) },
    { id: "fall", name: "Fall 2026", createdAt: new Date(2026, 8, 1) },
  ];

  it("is null when the URL names no semester", () => {
    expect(missingSemesterFallback(semesters, undefined, "winter")).toBeNull();
  });

  it("is null when the URL names a semester in the list", () => {
    expect(missingSemesterFallback(semesters, "fall", "winter")).toBeNull();
  });

  it("is null when the account has no semesters at all", () => {
    expect(missingSemesterFallback([], "deleted", "deleted")).toBeNull();
  });

  it("returns the last opened semester when the URL's semester is missing", () => {
    expect(missingSemesterFallback(semesters, "deleted", "winter")).toEqual(semesters[0]);
  });

  it("falls back to the newest semester when the last opened one is also missing or unset", () => {
    expect(missingSemesterFallback(semesters, "deleted", "deleted")).toEqual(semesters[1]);
    expect(missingSemesterFallback(semesters, "deleted", null)).toEqual(semesters[1]);
  });
});
