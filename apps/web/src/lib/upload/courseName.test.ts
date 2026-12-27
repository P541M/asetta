import { describe, expect, it } from "vitest";
import { extractCourseName, isOtherCourse } from "./courseName";

describe("extractCourseName", () => {
  it.each([
    ["CIS 3760 Software Engineering", "CIS3760"],
    ["MATH1010A Calculus", "MATH1010A"],
    ["Course: Intro to Programming", "Intro to Programming"],
  ])("reads %j as %s", (text, expected) => {
    expect(extractCourseName(text)).toBe(expected);
  });

  it("is null when there is no code or course title", () => {
    expect(extractCourseName("Welcome to the class")).toBeNull();
  });

  it("doesn't read a term such as Winter 2027 as the course code", () => {
    expect(extractCourseName("Course outline, Winter 2027\nCIS 3760 Software Engineering")).toBe(
      "CIS3760",
    );
  });

  it.each([
    ["Fall 2026 syllabus\nCIS 3760", "CIS3760"],
    ["Summer 2026\nMATH 1200 Linear Algebra", "MATH1200"],
    ["FALL 2026\nCIS 3760", "CIS3760"],
    ["WINTER 2027 ENGG 4450", "ENGG4450"],
  ])("skips the term in %j", (text, expected) => {
    expect(extractCourseName(text)).toBe(expected);
  });

  it.each([
    ["CIS*3760 Software Engineering", "CIS3760"],
    ["COMP-1405 Intro to Computer Science", "COMP1405"],
    ["CIS3760", "CIS3760"],
    ["Course code: ECON 101", "ECON101"],
  ])("reads the code format in %j as %s", (text, expected) => {
    expect(extractCourseName(text)).toBe(expected);
  });

  it.each([
    ["lowercase letters", "see room 2026 on the map"],
    ["letters inside a word", "Interim 2026 notes"],
  ])("needs capitals at a word boundary (%s)", (_label, text) => {
    expect(extractCourseName(text)).toBeNull();
  });
});

describe("isOtherCourse", () => {
  it.each([
    ["BIOL 1090", "ECON 1050", true],
    ["BIOL 1090", "BIOL 1080", true],
    ["math 2050", "STAT 2050", true],
    ["CIS 3760", "CIS*3760: Software Engineering", false],
    ["MATH/STAT 2050", "MATH 2050", false],
    ["MATH 2050", "STAT/MATH 2050", false],
    ["Biology", "ECON 1050", false],
    ["BIOL 1090", "Introduction to Economics", false],
  ])("%j and %j: %s", (saved, found, expected) => {
    expect(isOtherCourse(saved, found)).toBe(expected);
  });
});
