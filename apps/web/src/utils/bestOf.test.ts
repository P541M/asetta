import { describe, expect, it } from "vitest";
import { makeAssessment } from "@/test/assessments";
import {
  bestOfGroups,
  bestOfText,
  isBestOfCount,
  MAX_BEST_OF_COUNT,
  parseBestOfCount,
  sameSeries,
  settleBestOf,
  sharedCount,
  sumOfLargest,
} from "./bestOf";

describe("isBestOfCount", () => {
  it("accepts integers from 1 to MAX_BEST_OF_COUNT", () => {
    expect(isBestOfCount(1)).toBe(true);
    expect(isBestOfCount(8)).toBe(true);
    expect(isBestOfCount(MAX_BEST_OF_COUNT)).toBe(true);
  });

  it("rejects out-of-range, fractional and non-number values", () => {
    for (const bad of [0, -1, MAX_BEST_OF_COUNT + 1, 2.5, NaN, Infinity, "8", null, undefined]) {
      expect(isBestOfCount(bad)).toBe(false);
    }
  });
});

describe("bestOfGroups", () => {
  it("keeps the same group key in two courses separate", () => {
    const a1 = makeAssessment({
      id: "1",
      courseName: "CIS 3760",
      bestOf: { group: "quizzes", count: 8, of: 10 },
    });
    const a2 = makeAssessment({
      id: "2",
      courseName: "CIS 3760",
      bestOf: { group: "quizzes", count: 8, of: 10 },
    });
    const b1 = makeAssessment({
      id: "3",
      courseName: "ECON 1050",
      bestOf: { group: "quizzes", count: 3, of: 4 },
    });
    const plain = makeAssessment({ id: "4", courseName: "CIS 3760" });

    expect(bestOfGroups([a1, plain, b1, a2])).toEqual([[a1, a2], [b1]]);
  });
});

describe("sharedCount", () => {
  it("picks the count most members hold", () => {
    expect(sharedCount([8, 8, 5])).toBe(8);
    expect(sharedCount([5, 8, 5])).toBe(5);
  });

  it("picks the larger count on a tie", () => {
    expect(sharedCount([5, 8])).toBe(8);
    expect(sharedCount([8, 5, 5, 8])).toBe(8);
  });
});

describe("settleBestOf", () => {
  it("resolves shared count and live member count and keeps ungrouped references", () => {
    const plain = makeAssessment({ id: "p" });
    const q1 = makeAssessment({ id: "q1", bestOf: { group: "q", count: 8, of: 1 } });
    const q2 = makeAssessment({ id: "q2", bestOf: { group: "q", count: 6, of: 1 } });
    const q3 = makeAssessment({ id: "q3", bestOf: { group: "q", count: 8, of: 1 } });

    const settled = settleBestOf([plain, q1, q2, q3]);
    expect(settled[0]).toBe(plain);
    expect(settled[1].bestOf).toEqual({ group: "q", count: 8, of: 3 });
    expect(settled[2].bestOf).toEqual({ group: "q", count: 8, of: 3 });
    expect(settled[3].bestOf).toEqual({ group: "q", count: 8, of: 3 });
  });

  it("returns the same array when no assessments are grouped", () => {
    const list = [makeAssessment({ id: "1" }), makeAssessment({ id: "2" })];
    expect(settleBestOf(list)).toBe(list);
  });
});

describe("bestOfText", () => {
  it("shows both numbers when the group has more items than the count", () => {
    expect(bestOfText({ group: "q", count: 8, of: 10 })).toBe("Best 8 of 10");
  });

  it("omits the total when the group has no more items than the count", () => {
    expect(bestOfText({ group: "q", count: 8, of: 8 })).toBe("Best 8");
    expect(bestOfText({ group: "q", count: 8, of: 6 })).toBe("Best 8");
  });
});

describe("sumOfLargest", () => {
  it("sums the largest k values", () => {
    expect(sumOfLargest([2, 10, 5, 8], 2)).toBe(18);
    expect(sumOfLargest([2, 5], 5)).toBe(7);
    expect(sumOfLargest([2, 5], 0)).toBe(0);
    expect(sumOfLargest([], 3)).toBe(0);
  });
});

describe("parseBestOfCount", () => {
  it("parses whole numbers from 1 to 100 and rejects everything else", () => {
    expect(parseBestOfCount("8")).toBe(8);
    expect(parseBestOfCount(" 100 ")).toBe(100);
    expect(parseBestOfCount("0")).toBeNull();
    expect(parseBestOfCount("101")).toBeNull();
    expect(parseBestOfCount("8.5")).toBeNull();
    expect(parseBestOfCount("-2")).toBeNull();
    expect(parseBestOfCount("8a")).toBeNull();
    expect(parseBestOfCount("")).toBeNull();
  });
});

describe("sameSeries", () => {
  it("ticks every ungrouped non-bonus item in the course with the same numbered prefix", () => {
    const q1 = makeAssessment({ id: "q1", assignmentName: "Quiz 1" });
    const q2 = makeAssessment({ id: "q2", assignmentName: "quiz 2" });
    const q10 = makeAssessment({ id: "q10", assignmentName: "Quiz 10 (extra)" });
    const otherCourse = makeAssessment({
      id: "oc",
      courseName: "MATH 1200",
      assignmentName: "Quiz 3",
    });
    const bonusQuiz = makeAssessment({ id: "bq", assignmentName: "Quiz 4", isBonus: true });
    const groupedQuiz = makeAssessment({
      id: "gq",
      assignmentName: "Quiz 5",
      bestOf: { group: "other", count: 2, of: 3 },
    });
    const lab1 = makeAssessment({ id: "l1", assignmentName: "Lab 1" });

    expect(sameSeries([q1, q2, q10, otherCourse, bonusQuiz, groupedQuiz, lab1], q1)).toEqual([
      "q1",
      "q2",
      "q10",
    ]);
  });

  it("returns only the opened item when its name has no number", () => {
    const midterm = makeAssessment({ id: "m1", assignmentName: "Midterm" });
    const finalExam = makeAssessment({ id: "f1", assignmentName: "Final exam" });
    expect(sameSeries([midterm, finalExam], midterm)).toEqual(["m1"]);
  });

  it("returns only the opened item when its name starts with a number", () => {
    const first = makeAssessment({ id: "1", assignmentName: "1st Quiz" });
    const second = makeAssessment({ id: "2", assignmentName: "2nd Exam" });
    expect(sameSeries([first, second], first)).toEqual(["1"]);
  });
});
