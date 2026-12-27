import { Readable } from "node:stream";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCalendarFirestore } from "@/test/calendarFirestore";
import { minimalPdf } from "@/test/pdf";
import type { ExtractionResult } from "../types/upload";
import { dateString } from "../utils/dateUtils";
import { normalizeExtractedAssessment, type ExtractedAssessment } from "./upload/normalize";

let currentDb: ReturnType<typeof fakeCalendarFirestore>["db"];
let verifyIdTokenMock = vi.fn();
let getAdminMock = vi.fn();
let extractMock = vi.fn<(...args: unknown[]) => Promise<ExtractedAssessment[]>>();

vi.mock("./firebase-admin", () => ({
  getAdmin: () => getAdminMock(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args: unknown[]) => verifyIdTokenMock(...args) }),
}));

vi.mock("firebase-admin/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase-admin/firestore")>();
  return {
    ...actual,
    getFirestore: () => currentDb,
  };
});

vi.mock("./upload/gemini", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./upload/gemini")>();
  return {
    ...actual,
    extractAssessmentsWithAI: (...args: unknown[]) => extractMock(...args),
  };
});

import uploadHandler from "../pages/api/upload";

interface UploadJson {
  success: boolean;
  message: string;
  data: ExtractionResult;
  unreadFiles: unknown[];
}

async function uploadRequest(
  files: { name: string; lines: string[] }[],
  semesterId = "fall",
): Promise<NextApiRequest> {
  const form = new FormData();
  form.append("semesterId", semesterId);
  form.append("localDate", dateString(new Date()));
  for (const file of files) {
    const pdf = minimalPdf(file.lines);
    form.append("files", new File([new Uint8Array(pdf)], file.name, { type: "application/pdf" }));
  }
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  return Object.assign(Readable.from([body]), {
    method: "POST",
    headers: {
      authorization: "Bearer ok",
      "content-type": encoded.headers.get("content-type") ?? "",
      "content-length": String(body.length),
    },
  }) as unknown as NextApiRequest;
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      headers["content-type"] = "application/json";
      body = payload;
      return res;
    },
  };
  return {
    res: res as unknown as NextApiResponse,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body as UploadJson;
    },
  };
}

const extracted = (
  assignmentName: string,
  dueDate: string,
  { courseName = "CIS 3760", dueTime = "23:59", weight = 10 } = {},
) =>
  normalizeExtractedAssessment(
    { courseName, assignmentName, dueDate, dueTime, weight },
    { fallbackCourseName: "", fallbackAssignmentName: "", localDate: dateString(new Date()) },
  );

describe("POST /api/upload", () => {
  beforeEach(() => {
    getAdminMock = vi.fn().mockResolvedValue({});
    verifyIdTokenMock = vi.fn().mockResolvedValue({ uid: "u1" });
    extractMock = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves a moved assessment beside the old one and reports the pair", async () => {
    const fake = fakeCalendarFirestore({
      "users/u1/semesters/fall": { name: "Fall 2026" },
      "users/u1/semesters/fall/assessments/midterm-old": {
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        dueDate: "2026-11-02",
        dueTime: "18:00",
        weight: 25,
        status: "Not started",
      },
      "users/u1/semesters/fall/assessments/a1": {
        courseName: "CIS 3760",
        assignmentName: "Assignment 1",
        dueDate: "2026-10-20",
        dueTime: "23:59",
        weight: 15,
        status: "Not started",
      },
    });
    currentDb = fake.db;

    extractMock.mockResolvedValueOnce([
      extracted("Assignment 1", "2026-10-20", { weight: 15 }),
      extracted("Midterm", "2026-11-09", { dueTime: "18:00", weight: 25 }),
    ]);

    const res = mockRes();
    await uploadHandler(
      await uploadRequest([{ name: "cis-3760.pdf", lines: ["CIS 3760 Course Outline"] }]),
      res.res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.processedFiles).toBe(1);
    expect(res.body.data.totalAssessments).toBe(1);
    expect(res.body.data.alreadyThere).toBe(1);
    expect(res.body.data.moves).toHaveLength(1);

    const move = res.body.data.moves![0];
    expect(move).toEqual({
      id: "midterm-old",
      courseName: "CIS 3760",
      assignmentName: "Midterm",
      from: { dueDate: "2026-11-02", dueTime: "18:00" },
      to: { dueDate: "2026-11-09", dueTime: "18:00" },
      copy: { id: move.copy.id, weight: 25 },
    });

    expect(fake.store.get("users/u1/semesters/fall/assessments/midterm-old")?.dueDate).toBe(
      "2026-11-02",
    );
    expect(fake.store.get(`users/u1/semesters/fall/assessments/${move.copy.id}`)).toMatchObject({
      courseName: "CIS 3760",
      assignmentName: "Midterm",
      dueDate: "2026-11-09",
      dueTime: "18:00",
      weight: 25,
      status: "Not started",
    });
  });

  it("asks about a saved assessment the outline now dates, and changes nothing yet", async () => {
    const stored = {
      courseName: "CIS 3760",
      assignmentName: "Final exam",
      dueDate: "2026-09-01",
      dueTime: "23:59",
      weight: 40,
      status: "Not started",
      needsReview: true,
      dateAsWritten: "TBA",
    };
    const fake = fakeCalendarFirestore({
      "users/u1/semesters/fall": { name: "Fall 2026" },
      "users/u1/semesters/fall/assessments/final": { ...stored },
    });
    currentDb = fake.db;

    extractMock.mockResolvedValueOnce([extracted("Final exam", "2026-12-12", { weight: 40 })]);

    const res = mockRes();
    await uploadHandler(
      await uploadRequest([{ name: "cis-3760.pdf", lines: ["CIS 3760 Course Outline"] }]),
      res.res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.totalAssessments).toBe(1);
    expect(res.body.data.moves).toHaveLength(1);
    const move = res.body.data.moves![0];
    expect(move.from.dueDate).toBeNull();
    expect(fake.store.get("users/u1/semesters/fall/assessments/final")).toEqual(stored);
    expect(fake.store.get(`users/u1/semesters/fall/assessments/${move.copy.id}`)).toMatchObject({
      assignmentName: "Final exam",
      dueDate: "2026-12-12",
    });
  });

  it("reports no move for repeated names, and saves them as before", async () => {
    const fake = fakeCalendarFirestore({
      "users/u1/semesters/fall": { name: "Fall 2026" },
      "users/u1/semesters/fall/assessments/q1": {
        courseName: "CIS 3760",
        assignmentName: "Quiz",
        dueDate: "2026-10-20",
        dueTime: "23:59",
        weight: 5,
        status: "Not started",
      },
      "users/u1/semesters/fall/assessments/q2": {
        courseName: "CIS 3760",
        assignmentName: "Quiz",
        dueDate: "2026-10-27",
        dueTime: "23:59",
        weight: 5,
        status: "Not started",
      },
    });
    currentDb = fake.db;

    extractMock.mockResolvedValueOnce([
      extracted("Quiz", "2026-10-20", { weight: 5 }),
      extracted("Quiz", "2026-11-03", { weight: 5 }),
    ]);

    const res = mockRes();
    await uploadHandler(
      await uploadRequest([{ name: "cis-3760.pdf", lines: ["CIS 3760 Quizzes"] }]),
      res.res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.totalAssessments).toBe(1);
    expect(res.body.data.alreadyThere).toBe(1);
    expect(res.body.data.moves).toEqual([]);
  });

  it("reports nothing new for the same outline again", async () => {
    const fake = fakeCalendarFirestore({
      "users/u1/semesters/fall": { name: "Fall 2026" },
      "users/u1/semesters/fall/assessments/m1": {
        courseName: "CIS 3760",
        assignmentName: "Midterm",
        dueDate: "2026-11-02",
        dueTime: "18:00",
        weight: 25,
        status: "Not started",
      },
    });
    currentDb = fake.db;

    extractMock.mockResolvedValueOnce([
      extracted("Midterm", "2026-11-02", { dueTime: "18:00", weight: 25 }),
    ]);

    const res = mockRes();
    await uploadHandler(
      await uploadRequest([{ name: "cis-3760.pdf", lines: ["CIS 3760 Course Outline"] }]),
      res.res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.totalAssessments).toBe(0);
    expect(res.body.data.alreadyThere).toBe(1);
    expect(res.body.data.moves).toEqual([]);
    expect(res.body.message).toContain("nothing was added");
  });
});
