import { describe, expect, it } from "vitest";
import { figuresText } from "./gradeFigures";

describe("figuresText", () => {
  it("reads the current grade and needed average for the example", () => {
    const text = figuresText(72.5, 91.25, false);
    expect(text).toContain("72.5%");
    expect(text).toContain("91.3%");
    expect(text).toContain("Current grade");
    expect(text).toContain("Needed on what's left");
  });

  it("omits the needed sentence when there is no grade and nothing weighted is left", () => {
    const text = figuresText(null, null, false);
    expect(text).toContain("No grade yet");
    expect(text).not.toContain("Needed");
  });

  it("includes the secured note when the target is already met", () => {
    const text = figuresText(92, -5, false);
    expect(text).toContain("92.0%");
    expect(text).toContain("Nothing");
    expect(text).toContain("target is secured");
  });

  it("includes the over-100 note when more than full marks are needed", () => {
    const text = figuresText(60, 104, false);
    expect(text).toContain("60.0%");
    expect(text).toContain("104.0%");
    expect(text).toContain("more than full marks");
  });

  it("says everything is marked when nothing is left", () => {
    const text = figuresText(85, null, false);
    expect(text).toContain("85.0%");
    expect(text).toContain("Everything is marked");
  });

  it("says only bonus work is left when only bonus remains", () => {
    const text = figuresText(85, null, true);
    expect(text).toContain("85.0%");
    expect(text).toContain("Only bonus work is left");
  });
});
