import { describe, expect, it } from "vitest";
import { verdict } from "@/components/GradeDemo";
import {
  currentGrade,
  neededLabel,
  neededOnFinal,
  neededOnRest,
  parseFraction,
  parsePercent,
  percent,
  type DemoAssessment,
} from "./grades";

const item = (weight: number, mark: number | null): DemoAssessment => ({
  name: "Assessment",
  due: "Oct 1",
  weight,
  mark,
});

// The demo marks its final with `kind: "final"`, so the label never has to match the name.
const final = (mark: number | null): DemoAssessment => ({
  name: "Final exam",
  due: "Dec 15",
  weight: 40,
  mark,
  kind: "final",
});

const mixed = [item(20, 80), item(30, 90), item(50, null)];

describe("currentGrade", () => {
  it("is null with an empty list or nothing marked", () => {
    expect(currentGrade([])).toBeNull();
    expect(currentGrade([item(40, null), item(60, null)])).toBeNull();
  });

  it("is the weighted average of marked work", () => {
    expect(currentGrade(mixed)).toBeCloseTo(86);
  });

  it("handles everything marked", () => {
    expect(currentGrade([item(40, 75), item(60, 85)])).toBeCloseTo(81);
  });

  it("counts a mark of 0", () => {
    expect(currentGrade([item(50, 0), item(50, 80)])).toBeCloseTo(40);
  });

  it("is null when only a zero-weight item is marked", () => {
    expect(currentGrade([item(0, 90)])).toBeNull();
  });
});

describe("neededOnRest", () => {
  it("equals the target when nothing is marked", () => {
    expect(neededOnRest([item(40, null), item(60, null)], 80)).toBeCloseTo(80);
  });

  it("is null when everything is marked or the list is empty", () => {
    expect(neededOnRest([item(40, 75), item(60, 85)], 80)).toBeNull();
    expect(neededOnRest([], 80)).toBeNull();
  });

  it("is null when only zero-weight work is left", () => {
    expect(neededOnRest([item(100, 90), item(0, null)], 80)).toBeNull();
  });

  it("computes the average needed on remaining work", () => {
    expect(neededOnRest(mixed, 85)).toBeCloseTo(84);
  });

  it("returns values over 100 without capping", () => {
    expect(neededOnRest(mixed, 95)).toBeCloseTo(104);
  });

  it("returns a negative number when the target is already secured", () => {
    expect(neededOnRest(mixed, 40)).toBeCloseTo(-6);
  });
});

describe("neededLabel", () => {
  it("is for the final when only the final is unmarked", () => {
    expect(neededLabel([item(20, 80), item(40, 90), final(null)])).toBe("Needed on the final");
  });

  it("is for what is left when the final and another assessment are unmarked", () => {
    expect(neededLabel([item(20, 80), item(40, null), final(null)])).toBe("Needed on what's left");
  });

  it("does not mention the final when the final is marked and another assessment is left", () => {
    const label = neededLabel([item(20, 80), item(40, null), final(74)]);
    expect(label).toBe("Needed on what's left");
    expect(label).not.toMatch(/final/i);
  });

  it("tells the final by its kind, not by its name", () => {
    const namedFinalWithoutKind = { ...final(null), kind: undefined };
    expect(neededLabel([item(20, 80), namedFinalWithoutKind])).toBe("Needed on what's left");
  });
});

describe("verdict", () => {
  it("shows the needed label when the target is still reachable", () => {
    expect(verdict(83, [item(20, 80), item(40, 90), final(null)])).toEqual({
      figure: "83.0%",
      label: "Needed on the final",
      tone: "text-ink",
    });
    expect(verdict(50, [item(20, 80), item(40, null), final(null)])).toMatchObject({
      figure: "50.0%",
      label: "Needed on what's left",
      tone: "text-ink",
    });
  });

  it("keeps its own label when everything is marked, secured or out of reach", () => {
    const allMarked = [item(20, 80), item(40, 90), final(88)];
    expect(verdict(null, allMarked)).toEqual({
      figure: "-",
      label: "Everything is marked",
      tone: "text-muted",
    });
    const finalOnly = [item(20, 80), item(40, 90), final(null)];
    expect(verdict(0, finalOnly).label).toBe("Your target is already secured");
    expect(verdict(-6, finalOnly).label).toBe("Your target is already secured");
    expect(verdict(100.1, finalOnly).label).toBe("More than full marks: out of reach");
    expect(verdict(120, finalOnly).label).toBe("More than full marks: out of reach");
  });
});

describe("neededOnFinal", () => {
  it("computes the grade needed on the final", () => {
    expect(neededOnFinal(78, 40, 80)).toBeCloseTo(83);
  });

  it("is null when the final weight is 0", () => {
    expect(neededOnFinal(78, 0, 80)).toBeNull();
  });

  it("equals the target when the final is worth 100 percent", () => {
    expect(neededOnFinal(78, 100, 80)).toBeCloseTo(80);
  });

  it("returns values over 100 when the target is out of reach", () => {
    expect(neededOnFinal(60, 30, 80)).toBeCloseTo(126.67, 2);
  });

  it("returns a negative number when the target is already secured", () => {
    expect(neededOnFinal(95, 20, 70)).toBeCloseTo(-30);
  });

  it("is null for weights outside (0, 100] or NaN", () => {
    expect(neededOnFinal(78, -10, 80)).toBeNull();
    expect(neededOnFinal(78, 101, 80)).toBeNull();
    expect(neededOnFinal(78, Number.NaN, 80)).toBeNull();
  });
});

describe("percent", () => {
  it("formats to one decimal place without dropping .0", () => {
    expect(percent(72.5)).toBe("72.5");
    expect(percent(80)).toBe("80.0");
    expect(percent(83.333)).toBe("83.3");
    expect(percent(99.95)).toBe("100.0");
  });
});

describe("parsePercent", () => {
  it("parses whole numbers, decimals, commas, signs and trailing percent signs", () => {
    expect(parsePercent("12")).toBe(12);
    expect(parsePercent("12.")).toBe(12);
    expect(parsePercent("12,5")).toBe(12.5);
    expect(parsePercent(".5")).toBe(0.5);
    expect(parsePercent("72.5 %")).toBe(72.5);
    expect(parsePercent(" 80 ")).toBe(80);
    expect(parsePercent("+80")).toBe(80);
  });

  it("clamps to the 0 to 100 range", () => {
    expect(parsePercent("-5")).toBe(0);
    expect(parsePercent("150")).toBe(100);
  });

  it("rejects empty, non-numeric, fractional and scientific inputs", () => {
    for (const raw of ["", "%", "-", ".", "abc", "17/20", "1.2.3", "1,234.5", "1e2"]) {
      expect(parsePercent(raw)).toBeNull();
    }
  });
});

describe("parseFraction", () => {
  it("parses fractions with spaces and decimal commas", () => {
    expect(parseFraction("17/20")).toBe(85);
    expect(parseFraction(" 17 / 20 ")).toBe(85);
    expect(parseFraction("8,5/10")).toBe(85);
  });

  it("rounds to two decimals and clamps to 100", () => {
    expect(parseFraction("1/3")).toBe(33.33);
    expect(parseFraction("2/3")).toBe(66.67);
    expect(parseFraction("0/20")).toBe(0);
    expect(parseFraction("25/20")).toBe(100);
  });

  it("rejects zero denominators, malformed fractions and non-fractions", () => {
    for (const raw of ["17/0", "0/0", "17/", "/20", "-1/20", "85", "1/2/3", ""]) {
      expect(parseFraction(raw)).toBeNull();
    }
  });

  it("is null when both sides overflow to Infinity", () => {
    const huge = "9".repeat(400);
    expect(parseFraction(`${huge}/${huge}`)).toBeNull();
  });
});
