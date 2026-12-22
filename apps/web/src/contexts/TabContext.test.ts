import type { ParsedUrlQuery } from "querystring";
import { describe, expect, it } from "vitest";
import { isSamePlace, placeFromUrl, queryForPlace, tabFromUrl, type Place } from "./TabContext";

describe("tabFromUrl", () => {
  it.each([
    ["/dashboard", {}, "overview"],
    ["/dashboard/[semester]", { semester: "fall" }, "overview"],
    ["/dashboard/[semester]/calendar", { semester: "fall" }, "calendar"],
    ["/dashboard/[semester]/assessments", { tab: "add" }, "add"],
    ["/dashboard/assessments", {}, "assessments"],
    ["/dashboard/[semester]", { tab: "nonsense" }, "overview"],
  ])("opens %s %j on %s", (pathname, query, tab) => {
    expect(tabFromUrl(query, pathname)).toBe(tab);
  });

  it.each([
    ["/dashboard/[semester]/grades", {}],
    ["/dashboard/[semester]", { tab: "grades", course: "CIS%203760" }],
    ["/dashboard/[semester]", { tab: "assessments", course: "CIS%203760" }],
  ])("opens an old course link, %s %j, in Courses", (pathname, query) => {
    expect(tabFromUrl(query, pathname)).toBe("courses");
  });
});

describe("placeFromUrl", () => {
  it("reads the course on the Courses tab", () => {
    expect(placeFromUrl({ tab: "courses", course: "CIS%203760" }, "/dashboard/[semester]")).toEqual(
      { tab: "courses", course: "CIS 3760" },
    );
  });

  it("drops the course on a tab other than Courses", () => {
    expect(
      placeFromUrl({ tab: "calendar", course: "CIS%203760" }, "/dashboard/[semester]"),
    ).toEqual({ tab: "calendar", course: null });
  });

  it("opens an old /grades link with a course on that course", () => {
    expect(placeFromUrl({ course: "CIS%203760" }, "/dashboard/[semester]/grades")).toEqual({
      tab: "courses",
      course: "CIS 3760",
    });
  });

  it("keeps a malformed course value without throwing", () => {
    expect(placeFromUrl({ tab: "courses", course: "%ZZ" }, "/dashboard/[semester]")).toEqual({
      tab: "courses",
      course: "%ZZ",
    });
  });

  it("ignores a repeated course parameter", () => {
    expect(
      placeFromUrl({ tab: "courses", course: ["CIS%203760", "MATH%20101"] }, "/dashboard"),
    ).toEqual({ tab: "courses", course: null });
  });
});

describe("queryForPlace", () => {
  it("keeps existing parameters and drops course when opening a tab", () => {
    const initial: ParsedUrlQuery = { semester: "fall", tab: "courses", course: "CIS%203760" };
    const next = queryForPlace(initial, { tab: "calendar", course: null });

    expect(next).toEqual({ semester: "fall", tab: "calendar" });
    expect(initial).toEqual({ semester: "fall", tab: "courses", course: "CIS%203760" });
  });

  it("sets tab and encoded course when opening a course", () => {
    const initial: ParsedUrlQuery = { semester: "fall" };
    const next = queryForPlace(initial, { tab: "courses", course: "CIS 3760" });

    expect(next).toEqual({ semester: "fall", tab: "courses", course: "CIS%203760" });
    expect(initial).toEqual({ semester: "fall" });
  });

  it.each(["CIS 3760", "A/B", "100% Math", "C++", "Art & Design?"])(
    "round-trips %s through URLSearchParams",
    (course) => {
      const place: Place = { tab: "courses", course };
      const query = queryForPlace({ semester: "fall" }, place);
      const params = new URLSearchParams(
        Object.entries(query).map(([key, value]) => [key, String(value)]),
      );
      const parsed: ParsedUrlQuery = Object.fromEntries(new URLSearchParams(params.toString()));

      expect(placeFromUrl(parsed, "/dashboard/[semester]")).toEqual(place);
    },
  );
});

describe("isSamePlace", () => {
  it.each<[Place, Place, boolean]>([
    [{ tab: "overview", course: null }, { tab: "overview", course: null }, true],
    [{ tab: "overview", course: null }, { tab: "calendar", course: null }, false],
    [{ tab: "courses", course: "CIS 3760" }, { tab: "courses", course: "CIS 3760" }, true],
    [{ tab: "courses", course: null }, { tab: "courses", course: "CIS 3760" }, false],
    [{ tab: "courses", course: "CIS 3760" }, { tab: "courses", course: "MATH 101" }, false],
  ])("compares %j and %j as %s", (a, b, expected) => {
    expect(isSamePlace(a, b)).toBe(expected);
  });
});
