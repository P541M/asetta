import type { User } from "firebase/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COURSE_GONE, NOT_SENT, outlineSelection, requestCourseUpdate } from "./courseUpdateClient";

const user = { getIdToken: () => Promise.resolve("token") } as unknown as User;
const fetchMock = vi.fn();

const send = (source: File | string = "The midterm moved.") =>
  requestCourseUpdate(
    user,
    { semesterId: "fall", courseName: "CIS 3760", source },
    new AbortController().signal,
  );

const answers = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe("requestCourseUpdate", () => {
  beforeEach(() => vi.stubGlobal("fetch", fetchMock));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("sends a message as text and gives back what was found", async () => {
    answers({ success: true, data: { source: "message", found: [] } });
    expect(await send()).toMatchObject({ status: "success", answer: { source: "message" } });
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.get("text")).toBe("The midterm moved.");
    expect(form.get("courseName")).toBe("CIS 3760");
    expect(form.has("files")).toBe(false);
  });

  it("says the course is gone, whichever of the two the route missed", async () => {
    for (const error of ["Course not found", "Semester not found"]) {
      answers({ success: false, error }, 400);
      expect(await send()).toMatchObject({ error: COURSE_GONE });
    }
  });

  it("carries a limit and a busy answer through", async () => {
    answers({ success: false, error: "DAILY_QUOTA_EXCEEDED", quotaType: "user" }, 429);
    expect(await send()).toMatchObject({ status: "daily_quota_exceeded" });
    answers({ success: false, error: "RATE_LIMITED", retryAfter: 90 }, 429);
    expect(await send()).toMatchObject({ status: "rate_limited", retryAfter: 90 });
  });

  it("says it didn't go through for a dropped connection or a page of HTML", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await send()).toMatchObject({ error: NOT_SENT });
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response("<!DOCTYPE html>", { status: 504 }));
    expect(await send()).toMatchObject({ error: NOT_SENT });
  });
});

describe("outlineSelection", () => {
  const pdf = { name: "a.pdf", size: 10, type: "application/pdf" };

  it("takes one PDF, and says why not otherwise", () => {
    expect(outlineSelection([pdf])).toEqual({ file: pdf });
    expect(outlineSelection([])).toBeNull();
    expect(outlineSelection([pdf, pdf])).toMatchObject({
      error: expect.stringContaining("one PDF"),
    });
    expect(outlineSelection([{ ...pdf, type: "text/plain" }])).toHaveProperty("error");
    expect(outlineSelection([{ ...pdf, size: 5_000_000 }])).toHaveProperty("error");
  });
});
