import fs from "node:fs";
import { Readable } from "node:stream";
import type { NextApiRequest, NextApiResponse } from "next";
import { FieldValue } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCalendarFirestore } from "@/test/calendarFirestore";
import { minimalPdf, scannedPdf } from "@/test/pdf";
import type { CourseUpdateAnswer } from "../types/courseUpdate";
import { dateString } from "../utils/dateUtils";
import { GeminiError } from "./upload/gemini";
import { uploadUsagePath } from "./upload/quota";

let fake: ReturnType<typeof fakeCalendarFirestore>;
let verifyIdTokenMock = vi.fn();
let askMock = vi.fn<(request: unknown) => Promise<string>>();

vi.mock("./firebase-admin", () => ({ getAdmin: () => Promise.resolve({}) }));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args: unknown[]) => verifyIdTokenMock(...args) }),
}));

vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  getFirestore: () => fake.db,
}));

vi.mock("./upload/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upload/gemini")>()),
  askGemini: (request: unknown) => askMock(request),
}));

import handler from "../pages/api/course-update";

interface Request {
  text?: string;
  pdfs?: Buffer[];
  semesterId?: string;
  courseName?: string;
  token?: string | null;
}

async function request({
  text,
  pdfs = [],
  semesterId = "fall",
  courseName = "CIS 3760",
  token = "ok",
}: Request) {
  const form = new FormData();
  form.append("semesterId", semesterId);
  form.append("courseName", courseName);
  form.append("localDate", dateString(new Date()));
  if (text !== undefined) form.append("text", text);
  for (const pdf of pdfs) {
    form.append(
      "files",
      new File([new Uint8Array(pdf)], "outline.pdf", { type: "application/pdf" }),
    );
  }
  const encoded = new Response(form);
  const body = Buffer.from(await encoded.arrayBuffer());
  return Object.assign(Readable.from([body]), {
    method: "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": encoded.headers.get("content-type") ?? "",
      "content-length": String(body.length),
    },
  }) as unknown as NextApiRequest;
}

async function send(options: Request) {
  const result = {
    status: 0,
    body: undefined as unknown as {
      success: boolean;
      error?: string;
      message?: string;
      quotaType?: string;
      data: CourseUpdateAnswer;
    },
  };
  const res = {
    setHeader: () => res,
    status(code: number) {
      result.status = code;
      return res;
    },
    json(payload: typeof result.body) {
      result.body = payload;
      return res;
    },
  };
  await handler(await request(options), res as unknown as NextApiResponse);
  return result;
}

const MESSAGE = "The midterm moves to October 23.";
const REPLY = JSON.stringify([
  {
    assignmentName: "Midterm",
    source: "The midterm moves to October 23",
    isNew: false,
    dateAsWritten: "October 23",
    dueDate: "2026-10-23",
    dateShift: "",
    dueTime: "",
    weight: "",
  },
]);
const pdf = () => minimalPdf(["CIS 3760 Course Outline", "Midterm October 23 25%"]);

const SEED = {
  "users/u1/semesters/fall": { name: "Fall 2026" },
  "users/u1/semesters/fall/assessments/m": {
    courseName: "CIS 3760",
    assignmentName: "Midterm",
    dueDate: "2026-10-16",
  },
  "users/u2/semesters/theirs": { name: "Theirs" },
};

describe("POST /api/course-update", () => {
  let usagePath: string;
  const counted = () => fake.store.get(usagePath)?.files;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 1, 12, 0));
    usagePath = uploadUsagePath("u1", new Date());
    fake = fakeCalendarFirestore(SEED);
    verifyIdTokenMock = vi.fn().mockResolvedValue({ uid: "u1" });
    askMock = vi.fn().mockResolvedValue(REPLY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([
    ["a message", { text: MESSAGE }],
    ["an outline", { pdfs: [pdf()] }],
  ])("reads %s and writes only the day's count", async (_label, source) => {
    const before = new Map(fake.store);
    const res = await send(source);

    expect(res.status).toBe(200);
    expect(res.body.data.found).toMatchObject([{ assignmentName: "Midterm" }]);
    expect(askMock).toHaveBeenCalledTimes(1);
    expect(counted()).toBe(1);
    fake.store.delete(usagePath);
    expect(fake.store).toEqual(before);
  });

  it("gives Gemini the message and nothing of the course", async () => {
    await send({ text: MESSAGE });
    expect(JSON.stringify(askMock.mock.calls)).toContain(MESSAGE);
    expect(JSON.stringify(askMock.mock.calls)).not.toContain("CIS 3760");
  });

  it("counts a line break once", async () => {
    const res = await send({ text: `${"a\n".repeat(9_999)}b` });
    expect(res.status).toBe(200);
  });

  it("answers 401 without a token", async () => {
    const res = await send({ text: MESSAGE, token: null });
    expect(res.status).toBe(401);
    expect(askMock).not.toHaveBeenCalled();
  });

  it.each([
    ["another student's semester", { text: MESSAGE, semesterId: "theirs" }],
    ["an unknown course", { text: MESSAGE, courseName: "BIOL 1090" }],
    ["no file and no text", {}],
    ["a blank message", { text: " \n " }],
    ["both", { text: MESSAGE, pdfs: [pdf()] }],
    ["two files", { pdfs: [pdf(), pdf()] }],
    ["a message over the limit", { text: "a".repeat(20_001) }],
  ])("refuses %s without reading or counting", async (_label, source) => {
    const res = await send(source);
    expect(res.status).toBe(400);
    expect(askMock).not.toHaveBeenCalled();
    expect(counted()).toBeUndefined();
  });

  it("says how long a message over the limit is", async () => {
    expect((await send({ text: "a".repeat(24_310) })).body.error).toContain("24,310");
  });

  it("refuses the 21st of the day", async () => {
    fake.store.set(usagePath, { files: 20 });
    const res = await send({ text: MESSAGE });
    expect(res.status).toBe(429);
    expect(res.body.quotaType).toBe("user");
    expect(askMock).not.toHaveBeenCalled();
  });

  it("refuses a scan without counting it", async () => {
    const res = await send({ pdfs: [scannedPdf()] });
    expect(res.status).toBe(422);
    expect(res.body.message).toContain("no text");
    expect(counted()).toBeUndefined();
  });

  it.each([
    ["DAILY_QUOTA_EXCEEDED", 429],
    ["RATE_LIMITED", 429],
    ["UNAVAILABLE", 503],
  ] as const)("gives the file back when Gemini answers %s", async (reason, status) => {
    askMock.mockRejectedValue(new GeminiError(reason));
    const res = await send({ text: MESSAGE });
    expect(res.status).toBe(status);
    const files = counted() as FieldValue;
    expect(files.isEqual(FieldValue.increment(-1))).toBe(true);
  });

  it("keeps counting a read that failed, and never logs the text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    askMock.mockResolvedValue("zebra, not json");
    const res = await send({ text: `zebra ${MESSAGE}` });
    expect(res.status).toBe(503);
    expect(counted()).toBe(1);
    expect(log).toHaveBeenCalled();
    expect(
      log.mock.calls
        .flat()
        .map((part) => (part instanceof Object ? String((part as { error?: Error }).error) : part))
        .join(" "),
    ).not.toContain("zebra");
  });

  it.each([
    ["success", () => Promise.resolve(REPLY)],
    ["a failure", () => Promise.reject(new Error("slow"))],
  ])("deletes the temp file after %s", async (_label, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const removed = vi.spyOn(fs.promises, "rm");
    askMock.mockImplementation(answer);
    await send({ pdfs: [pdf()] });
    expect(removed).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(removed.mock.calls[0][0] as string)).toBe(false);
  });
});
