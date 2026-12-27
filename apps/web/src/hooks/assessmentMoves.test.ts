import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTransaction, type Transaction } from "firebase/firestore";
import type { MovedAssessment } from "../types/upload";
import { moveAssessments } from "./assessmentMoves";

vi.mock("../lib/firestore", () => ({
  db: { kind: "mock-db" },
}));

const SERVER_TIME = { kind: "serverTimestamp" };
const DELETE_FIELD = { kind: "deleteField" };

vi.mock("firebase/firestore", () => ({
  deleteField: vi.fn(() => DELETE_FIELD),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join("/") })),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => SERVER_TIME),
}));

interface FakeRef {
  path: string;
}

const makeMove = (overrides: Partial<MovedAssessment> = {}): MovedAssessment => ({
  id: "saved-1",
  courseName: "CIS 3760",
  assignmentName: "Midterm",
  from: { dueDate: "2026-11-02", dueTime: "18:00" },
  to: { dueDate: "2026-11-09", dueTime: "19:30" },
  copy: { id: "copy-1", weight: 25 },
  ...overrides,
});

const makeUser = (getIdToken = vi.fn().mockResolvedValue("token")) =>
  ({ uid: "u1", getIdToken }) as unknown as User;

describe("moveAssessments", () => {
  let docs: Map<string, Record<string, unknown>>;
  let tx: {
    get: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    docs = new Map();
    tx = {
      get: vi.fn(async (ref: FakeRef) => {
        const data = docs.get(ref.path);
        return {
          exists: () => data !== undefined,
          data: () => data,
        };
      }),
      update: vi.fn(),
      delete: vi.fn(),
    };
    vi.mocked(runTransaction).mockImplementation(async (_db, callback) =>
      callback(tx as unknown as Transaction),
    );
  });

  it("changes only the date and time of the saved one, and deletes the copy", async () => {
    const move = makeMove();
    docs.set("users/u1/semesters/fall/assessments/saved-1", {
      dueDate: "2026-11-02",
      dueTime: "18:00",
      status: "Submitted",
      mark: 88,
    });
    docs.set("users/u1/semesters/fall/assessments/copy-1", {
      dueDate: "2026-11-09",
      dueTime: "19:30",
      status: "Not started",
      weight: 25,
    });

    const moved = await moveAssessments(makeUser(), "fall", [move]);

    expect(moved).toEqual(new Set(["saved-1"]));
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.update).toHaveBeenCalledWith(
      { path: "users/u1/semesters/fall/assessments/saved-1" },
      { dueDate: "2026-11-09", dueTime: "19:30", updatedAt: SERVER_TIME },
    );
    expect(tx.delete).toHaveBeenCalledTimes(1);
    expect(tx.delete).toHaveBeenCalledWith({ path: "users/u1/semesters/fall/assessments/copy-1" });
  });

  it("gives an undated one the outline's date and clears its flag and wording", async () => {
    const move = makeMove({
      from: { dueDate: null, dueTime: "23:59" },
      to: { dueDate: "2026-12-12", dueTime: "19:00" },
    });
    docs.set("users/u1/semesters/fall/assessments/saved-1", {
      dueDate: "2026-10-15",
      dueTime: "23:59",
      needsReview: true,
      dateAsWritten: "TBA",
      status: "In progress",
      mark: 70,
      notes: "<p>Mine</p>",
    });
    docs.set("users/u1/semesters/fall/assessments/copy-1", {
      dueDate: "2026-12-12",
      dueTime: "19:00",
      status: "Not started",
      weight: 25,
    });

    const moved = await moveAssessments(makeUser(), "fall", [move]);

    expect(moved).toEqual(new Set(["saved-1"]));
    expect(tx.update).toHaveBeenCalledWith(
      { path: "users/u1/semesters/fall/assessments/saved-1" },
      {
        dueDate: "2026-12-12",
        dueTime: "19:00",
        needsReview: DELETE_FIELD,
        dateAsWritten: DELETE_FIELD,
        updatedAt: SERVER_TIME,
      },
    );
    expect(tx.delete).toHaveBeenCalledWith({ path: "users/u1/semesters/fall/assessments/copy-1" });
  });

  it("leaves the time out when it stays the same", async () => {
    const move = makeMove({ to: { dueDate: "2026-11-09", dueTime: "18:00" } });
    docs.set("users/u1/semesters/fall/assessments/saved-1", {
      dueDate: "2026-11-02",
      dueTime: "18:00",
      status: "Not started",
    });
    docs.set("users/u1/semesters/fall/assessments/copy-1", {
      dueDate: "2026-11-09",
      dueTime: "23:59",
      status: "Not started",
      weight: 25,
    });

    await moveAssessments(makeUser(), "fall", [move]);

    expect(tx.update).toHaveBeenCalledWith(
      { path: "users/u1/semesters/fall/assessments/saved-1" },
      { dueDate: "2026-11-09", updatedAt: SERVER_TIME },
    );
  });

  it("moves the others when one has changed", async () => {
    const first = makeMove({ id: "saved-1", copy: { id: "copy-1", weight: 25 } });
    const second = makeMove({
      id: "saved-2",
      assignmentName: "Lab 2",
      from: { dueDate: "2026-11-04", dueTime: "23:59" },
      to: { dueDate: "2026-11-11", dueTime: "23:59" },
      copy: { id: "copy-2", weight: 10 },
    });

    docs.set("users/u1/semesters/fall/assessments/saved-1", {
      dueDate: "2026-11-02",
      dueTime: "18:00",
      status: "Not started",
    });
    docs.set("users/u1/semesters/fall/assessments/copy-1", {
      dueDate: "2026-11-09",
      dueTime: "19:30",
      status: "Not started",
      weight: 25,
      notes: "<p>Edited</p>",
    });
    docs.set("users/u1/semesters/fall/assessments/saved-2", {
      dueDate: "2026-11-04",
      dueTime: "23:59",
      status: "Not started",
    });
    docs.set("users/u1/semesters/fall/assessments/copy-2", {
      dueDate: "2026-11-11",
      dueTime: "23:59",
      status: "Not started",
      weight: 10,
    });

    const moved = await moveAssessments(makeUser(), "fall", [first, second]);

    expect(moved).toEqual(new Set(["saved-2"]));
    expect(tx.update).toHaveBeenCalledTimes(1);
    expect(tx.update).toHaveBeenCalledWith(
      { path: "users/u1/semesters/fall/assessments/saved-2" },
      { dueDate: "2026-11-11", updatedAt: SERVER_TIME },
    );
    expect(tx.delete).toHaveBeenCalledTimes(1);
    expect(tx.delete).toHaveBeenCalledWith({ path: "users/u1/semesters/fall/assessments/copy-2" });
  });

  it("writes nothing when the token can't be read", async () => {
    const authError = new Error("auth/network-request-failed");
    const user = makeUser(vi.fn().mockRejectedValueOnce(authError));

    await expect(moveAssessments(user, "fall", [makeMove()])).rejects.toBe(authError);
    expect(runTransaction).not.toHaveBeenCalled();
  });
});
