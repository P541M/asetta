import { describe, expect, it } from "vitest";
import { newSemesterPath, semestersUnread } from "./semesterList";

describe("semestersUnread", () => {
  it("treats an empty cache snapshot before the server answers as unread", () => {
    expect(semestersUnread({ empty: true, fromCache: true, serverAnswered: false })).toBe(true);
  });

  it("is false when the server confirms the list is empty", () => {
    expect(semestersUnread({ empty: true, fromCache: false, serverAnswered: true })).toBe(false);
  });

  it("is false when the cache already holds semesters", () => {
    expect(semestersUnread({ empty: false, fromCache: true, serverAnswered: false })).toBe(false);
  });

  it("stays false if the connection drops after the server confirmed an empty list", () => {
    expect(semestersUnread({ empty: true, fromCache: true, serverAnswered: true })).toBe(false);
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
