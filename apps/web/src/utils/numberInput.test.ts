import { describe, expect, it } from "vitest";
import { parseFractionInput, parseNumberInput } from "./numberInput";

describe("parseNumberInput", () => {
  it.each([
    ["87.5", 87.5],
    ["87,5", 87.5],
    [",5", 0.5],
    [".5", 0.5],
    ["87,", 87],
    ["12.", 12],
    [" 40 ", 40],
    ["-5", -5],
    ["85%", 85],
    ["87,5 %", 87.5],
  ])("reads %j as %f", (raw, value) => {
    expect(parseNumberInput(raw)).toBe(value);
  });

  it.each(["", " ", "-", ".", ",", "%", "abc", "17abc", "17/", "17/20", "1.234,5", "8 7", "1e5"])(
    "reads no number in %j",
    (raw) => {
      expect(parseNumberInput(raw)).toBeNull();
    },
  );

  it("reads no number in more digits than a number can hold", () => {
    expect(parseNumberInput("9".repeat(400))).toBeNull();
  });
});

describe("parseFractionInput", () => {
  it.each([
    ["17/20", 85],
    [" 17 / 20 ", 85],
    ["17,5/20", 87.5],
    ["0/20", 0],
    ["22/20", 110],
  ])("works out %j as %f percent", (raw, percent) => {
    expect(parseFractionInput(raw)).toBe(percent);
  });

  it("keeps two decimals, so 2/3 fits its field", () => {
    expect(parseFractionInput("2/3")).toBe(66.67);
  });

  it.each(["", "17", "17/", "/20", "17/0", "0/0", "17/0,0", "17/20/2", "-5/20", "a/20", "17/20x"])(
    "works out nothing for %j",
    (raw) => {
      expect(parseFractionInput(raw)).toBeNull();
    },
  );
});
