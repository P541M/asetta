import { ApiError } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiError, extractAssessmentsWithAI } from "./gemini";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

const LOCAL_DATE = "2026-10-15";
const OUTLINE = "CIS 3760 Software Engineering\nAssignment 1 due 2026-10-20 worth 10%";
const SECOND = 1000;
const [MAIN, BACKUP] = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const answer = {
  text: JSON.stringify([
    { courseName: "CIS 3760", assignmentName: "Assignment 1", dueDate: "2026-10-20", weight: 10 },
  ]),
};
const apiError = (status: number, message: string) =>
  new ApiError({ status, message: JSON.stringify({ error: { code: status, message } }) });
const busy = () => apiError(503, "This model is currently experiencing high demand.");
const overLimit = (per: "minute" | "day") =>
  apiError(
    429,
    "You exceeded your current quota, please check your plan and billing details.\n* Quota " +
      `exceeded for metric: generate_content_free_tier_requests, limit: 15. Requests per ${per}.`,
  );

describe("extractAssessmentsWithAI", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    generateContent.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const modelsAsked = () => generateContent.mock.calls.map(([request]) => request.model);
  const failing = (failures: Record<string, () => Error>) =>
    generateContent.mockImplementation(async ({ model }: { model: string }) => {
      if (failures[model]) throw failures[model]();
      return answer;
    });

  /** Runs one extraction on the fake clock: what it gave, or what it threw. */
  const extract = async () => {
    const outcome = extractAssessmentsWithAI(OUTLINE, LOCAL_DATE).then(
      (assessments) => ({ assessments, error: undefined }),
      (error: unknown) => ({ assessments: undefined, error }),
    );
    await vi.runAllTimersAsync();
    return outcome;
  };
  const reason = async () => {
    const { error } = await extract();
    expect(error).toBeInstanceOf(GeminiError);
    return (error as GeminiError).reason;
  };

  it("reads the outline with one call when the main model answers", async () => {
    generateContent.mockResolvedValue(answer);
    const { assessments } = await extract();
    expect(assessments).toMatchObject([{ courseName: "CIS 3760", dueDate: "2026-10-20" }]);
    expect(modelsAsked()).toEqual([MAIN]);
  });

  it("asks a busy model again after a wait", async () => {
    generateContent.mockRejectedValueOnce(busy()).mockResolvedValue(answer);
    const { assessments } = await extract();
    expect(assessments).toHaveLength(1);
    expect(modelsAsked()).toEqual([MAIN, MAIN]);
  });

  it("asks again after a dropped connection", async () => {
    generateContent.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue(answer);
    const { assessments } = await extract();
    expect(assessments).toHaveLength(1);
    expect(modelsAsked()).toEqual([MAIN, MAIN]);
  });

  it("turns to the backup model when the main one stays busy", async () => {
    failing({ [MAIN]: busy });
    const { assessments } = await extract();
    expect(assessments).toHaveLength(1);
    expect(modelsAsked()).toEqual([MAIN, MAIN, BACKUP]);
  });

  it.each([
    ["is over its rate limit", () => overLimit("minute")],
    ["is out of its day's requests", () => overLimit("day")],
    ["is retired", () => apiError(404, "models/x is not found")],
    ["refuses the request", () => apiError(400, "Thinking level is not supported.")],
    ["doesn't answer in time", () => new DOMException("Aborted", "AbortError")],
  ])("turns to the backup model at once when the main one %s", async (_label, failure) => {
    failing({ [MAIN]: failure });
    const { assessments } = await extract();
    expect(assessments).toHaveLength(1);
    expect(modelsAsked()).toEqual([MAIN, BACKUP]);
  });

  it("is out for the day only when both models are", async () => {
    failing({ [MAIN]: () => overLimit("day"), [BACKUP]: () => overLimit("day") });
    expect(await reason()).toBe("DAILY_QUOTA_EXCEEDED");
  });

  it.each([
    ["one is out for the day and the other over its rate limit", "day", "minute"],
    ["both are over their rate limit", "minute", "minute"],
  ] as const)("asks for a short wait when %s", async (_label, main, backup) => {
    failing({ [MAIN]: () => overLimit(main), [BACKUP]: () => overLimit(backup) });
    expect(await reason()).toBe("RATE_LIMITED");
  });

  it("asks for a short wait when both models stay busy", async () => {
    failing({ [MAIN]: busy, [BACKUP]: busy });
    expect(await reason()).toBe("RATE_LIMITED");
  });

  it("is unavailable when both models refuse the key", async () => {
    const refusedKey = () => apiError(400, "API key not valid.");
    failing({ [MAIN]: refusedKey, [BACKUP]: refusedKey });
    expect(await reason()).toBe("UNAVAILABLE");
    expect(modelsAsked()).toEqual([MAIN, BACKUP]);
  });

  it("is unavailable without a key, and logs why", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await reason()).toBe("UNAVAILABLE");
    expect(generateContent).not.toHaveBeenCalled();
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).toContain("GEMINI_API_KEY");
  });

  it("gives up within the time one file has, however slow the answers are", async () => {
    const start = Date.now();
    generateContent.mockImplementation(
      ({ config }: { config: { httpOptions: { timeout: number } } }) =>
        new Promise((_resolve, reject) => {
          setTimeout(
            () => reject(new DOMException("Aborted", "AbortError")),
            config.httpOptions.timeout,
          );
        }),
    );
    const { error } = await extract();
    expect(Date.now() - start).toBeLessThanOrEqual(70 * SECOND);
    // Not a GeminiError: the file used Gemini's time, so it counts toward the student's day
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GeminiError);
  });

  it("counts the file when Gemini reports the timeout itself", async () => {
    const timedOut = () => apiError(504, "Deadline expired before operation could complete.");
    failing({ [MAIN]: timedOut, [BACKUP]: timedOut });
    const { error } = await extract();
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GeminiError);
    expect(modelsAsked()).toEqual([MAIN, BACKUP]);
  });

  it("sends no more than the start of a very long text", async () => {
    generateContent.mockResolvedValue(answer);
    await extractAssessmentsWithAI("a".repeat(5_000_000), LOCAL_DATE);
    expect(generateContent.mock.calls[0][0].contents.length).toBeLessThan(210_000);
  });

  it("throws a plain error for a reply that isn't the list asked for", async () => {
    generateContent.mockResolvedValue({ text: "Sorry" });
    const { error } = await extract();
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(GeminiError);
  });
});
