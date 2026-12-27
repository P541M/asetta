import { ApiError, GoogleGenAI, type Schema, ThinkingLevel } from "@google/genai";
import { parseAiAssessments } from "./aiResponse";
import type { ExtractedAssessment } from "./normalize";
import { ASSESSMENTS_SCHEMA, SYSTEM_INSTRUCTION, extractionPrompt } from "./prompt";

/**
 * Asked in this order. Each model has free limits of its own, so the second still answers when the
 * first is busy, over its limits or retired by Google.
 */
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const SECOND = 1000;
/** Everything one file may take. A full upload is four rounds of files in the route's 300 seconds. */
const FILE_BUDGET_MS = 70 * SECOND;
/** Leaves the second model time to answer when the first never does. */
const CALL_TIMEOUT_MS = 40 * SECOND;
/** Gemini refuses a call that gives it less time than this. */
const MIN_CALL_MS = 10 * SECOND;
const BUSY_WAIT_MS = 4 * SECOND;
/** Several times the longest outline. Past this, a PDF is a book, and its text is only cost. */
export const MAX_TEXT_LENGTH = 200_000;

/** Gemini gave no answer, so the file gets nothing and doesn't count toward the student's day. */
export class GeminiError extends Error {
  constructor(readonly reason: "DAILY_QUOTA_EXCEEDED" | "RATE_LIMITED" | "UNAVAILABLE") {
    super(reason);
    this.name = "GeminiError";
  }
}

type Failure = "daily" | "rate" | "busy" | "timeout" | "refused";

const failureOf = (error: unknown): Failure => {
  if (error instanceof ApiError) {
    // One status covers both limits; only the text says which ("PerDay" in the quota's ID)
    if (error.status === 429) return /per ?day/i.test(error.message) ? "daily" : "rate";
    if (error.status === 504) return "timeout";
    // Refused: a key Google rejects, a retired model (404), a setting the model doesn't take
    return error.status >= 500 ? "busy" : "refused";
  }
  // Anything else is a connection that dropped
  return error instanceof Error && error.name === "AbortError" ? "timeout" : "busy";
};

const reasonFor = (failures: Failure[]): GeminiError["reason"] => {
  if (failures.every((failure) => failure === "daily")) return "DAILY_QUOTA_EXCEEDED";
  return failures.every((failure) => failure === "refused") ? "UNAVAILABLE" : "RATE_LIMITED";
};

export interface GeminiRequest {
  contents: string;
  systemInstruction: string;
  responseSchema: Schema;
}

/** Gemini's reply, from the first model that answers. */
export async function askGemini({
  contents,
  systemInstruction,
  responseSchema,
}: GeminiRequest): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Upload: GEMINI_API_KEY is not set, so no outline can be read");
    throw new GeminiError("UNAVAILABLE");
  }

  const ai = new GoogleGenAI({ apiKey });
  const deadline = Date.now() + FILE_BUDGET_MS;
  /** How each model's last call failed. */
  const failures: Failure[] = [];

  for (const model of MODELS) {
    let failure: Failure = "busy";
    for (let attempt = 0; attempt < 2 && failure === "busy"; attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_MS) break;
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema,
            // The default level misses assessments in long outlines
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            httpOptions: { timeout: Math.min(CALL_TIMEOUT_MS, remaining) },
          },
        });
        return response.text ?? "";
      } catch (error) {
        failure = failureOf(error);
        console.error("Upload: Gemini gave no answer", { model, failure, error });
      }
    }
    failures.push(failure);
  }
  // A plain error, so the file counts: Gemini worked on it until the time ran out
  if (failures.includes("timeout")) throw new Error("Gemini took too long to read the outline");
  throw new GeminiError(reasonFor(failures));
}

/**
 * The assessments Gemini finds in an outline's text. Throws a `GeminiError` when Gemini gave no
 * answer, and a plain error when it took too long or its answer wasn't the list it was asked for.
 */
export async function extractAssessmentsWithAI(
  extractedText: string,
  localDate: string,
): Promise<ExtractedAssessment[]> {
  const text = extractedText.slice(0, MAX_TEXT_LENGTH);
  const reply = await askGemini({
    contents: extractionPrompt(text, localDate),
    systemInstruction: SYSTEM_INSTRUCTION,
    responseSchema: ASSESSMENTS_SCHEMA,
  });
  return parseAiAssessments(reply, text, localDate);
}
