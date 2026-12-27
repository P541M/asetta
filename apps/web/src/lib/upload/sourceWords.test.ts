import { describe, expect, it } from "vitest";
import { MAX_WORDS_LENGTH, wordsFrom } from "./sourceWords";

const words = wordsFrom(
  'Final  exam,December 12, 7:00 pm\nThe "midterm" is in week 6 \u2013 bring a pencil.',
);

describe("wordsFrom", () => {
  it.each([
    "Final exam, December 12, 7:00 pm",
    "FINAL EXAM, DECEMBER 12",
    "The \u201cmidterm\u201d is in week 6 - bring",
  ])("finds %j whatever its spacing, case, quotes and dashes", (passage) => {
    expect(words(passage)).not.toBe("");
  });

  it.each([
    ["a changed digit", "Final exam, December 13, 7:00 pm"],
    ["a made-up sentence", "The final exam is cancelled"],
    ["two places joined", "Final exam ... bring a pencil"],
    ["too little to mean anything", "a"],
    ["not text", 12],
  ])("gives nothing for %s", (_label, passage) => {
    expect(words(passage)).toBe("");
  });

  it("cleans control and bidi characters from what it shows", () => {
    expect(words("Final\u0007 exam\u202e, December 12")).toBe("Final exam, December 12");
  });

  it("cuts a long passage after checking all of it", () => {
    const long = "word ".repeat(100);
    const shown = wordsFrom(long)(long);
    expect(shown.length).toBeLessThanOrEqual(MAX_WORDS_LENGTH);
    expect(shown.endsWith("...")).toBe(true);
    expect(wordsFrom(long)(`${long} end`)).toBe("");
  });
});
