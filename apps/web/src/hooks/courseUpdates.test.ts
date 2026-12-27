import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTransaction, type DocumentData, type Transaction } from "firebase/firestore";
import { makeAssessment } from "@/test/assessments";
import type { UpdatePlan } from "../utils/courseUpdate";
import { applyCourseUpdate, undoCourseUpdate } from "./courseUpdates";

vi.mock("../lib/firestore", () => ({
  db: { kind: "mock-db" },
}));

const SERVER_TIME = { kind: "serverTimestamp" };
const DELETE_FIELD = { kind: "deleteField" };

vi.mock("firebase/firestore", () => {
  let next = 0;
  return {
    collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join("/") })),
    deleteField: vi.fn(() => DELETE_FIELD),
    doc: vi.fn((parent: { path?: string }, ...segments: string[]) =>
      segments.length === 0 ? { id: `replacement-${++next}` } : { path: segments.join("/") },
    ),
    runTransaction: vi.fn(),
    serverTimestamp: vi.fn(() => SERVER_TIME),
  };
});

interface FakeRef {
  path: string;
}

const path = (id: string) => `users/u1/semesters/fall/assessments/${id}`;
const user = { uid: "u1", getIdToken: vi.fn().mockResolvedValue("token") } as unknown as User;

const midterm = {
  courseName: "CIS 3760",
  assignmentName: "Midterm",
  dueDate: "2026-11-02",
  dueTime: "18:00",
  weight: 15,
  status: "Submitted",
  mark: 88,
};
const final = {
  courseName: "CIS 3760",
  assignmentName: "Final",
  dueDate: "2026-10-01",
  dueTime: "23:59",
  weight: 40,
  status: "Not started",
  needsReview: true,
  dateAsWritten: "TBA",
};
const lab = {
  courseName: "CIS 3760",
  assignmentName: "Lab",
  dueDate: "2026-10-05",
  dueTime: "23:59",
  weight: 5,
  status: "Not started",
};
const essay = {
  courseName: "CIS 3760",
  assignmentName: "Essay",
  dueDate: "2026-11-20",
  dueTime: "23:59",
  weight: 5,
  status: "Not started" as const,
};

const plan: UpdatePlan = {
  edits: [
    {
      id: "m",
      assignmentName: "Midterm",
      date: {
        from: { dueDate: "2026-11-02", dueTime: "18:00" },
        to: { dueDate: "2026-11-09", dueTime: "18:00" },
        words: "",
        isCounted: false,
      },
      weight: { from: 15, to: 20, words: "" },
    },
    {
      id: "f",
      assignmentName: "Final",
      date: {
        from: { dueDate: null, dueTime: "23:59" },
        to: { dueDate: "2026-12-12", dueTime: "19:00" },
        words: "",
        isCounted: false,
      },
    },
  ],
  adds: [{ id: "e", data: essay }],
  removes: [
    makeAssessment({
      id: "l",
      assignmentName: "Lab",
      dueDate: "2026-10-05",
      weight: 5,
      notes: "",
      needsReview: false,
    }),
  ],
};

describe("course updates", () => {
  let docs: Map<string, DocumentData>;
  let writes: [string, string, DocumentData?][];

  beforeEach(() => {
    docs = new Map([
      [path("m"), midterm],
      [path("f"), final],
      [path("l"), lab],
    ]);
    writes = [];
    const tx = {
      get: async (ref: FakeRef) => {
        const data = docs.get(ref.path);
        return { exists: () => data !== undefined, data: () => data };
      },
      set: (ref: FakeRef, data: DocumentData) => writes.push(["set", ref.path, data]),
      update: (ref: FakeRef, data: DocumentData) => writes.push(["update", ref.path, data]),
      delete: (ref: FakeRef) => writes.push(["delete", ref.path]),
    };
    vi.mocked(runTransaction).mockImplementation(async (_db, callback) =>
      callback(tx as unknown as Transaction),
    );
  });

  /** The docs as the update leaves them. */
  const applied = () => {
    docs.set(path("m"), { ...midterm, dueDate: "2026-11-09", weight: 20 });
    const moved: DocumentData = { ...final, dueDate: "2026-12-12", dueTime: "19:00" };
    delete moved.needsReview;
    delete moved.dateAsWritten;
    docs.set(path("f"), moved);
    docs.set(path("e"), essay);
    docs.delete(path("l"));
  };

  it("writes only the ticked fields, adds, and deletes", async () => {
    const { left } = await applyCourseUpdate(user, "fall", plan, new Map());

    expect(left).toEqual([]);
    expect(writes).toStrictEqual([
      ["update", path("m"), { dueDate: "2026-11-09", weight: 20, updatedAt: SERVER_TIME }],
      [
        "update",
        path("f"),
        {
          dueDate: "2026-12-12",
          dueTime: "19:00",
          needsReview: DELETE_FIELD,
          dateAsWritten: DELETE_FIELD,
          updatedAt: SERVER_TIME,
        },
      ],
      ["set", path("e"), { ...essay, createdAt: SERVER_TIME }],
      ["delete", path("l")],
    ]);
  });

  it("leaves one changed since, and writes the others", async () => {
    docs.set(path("m"), { ...midterm, dueDate: "2026-11-03" });

    const { left, undo } = await applyCourseUpdate(user, "fall", plan, new Map());

    expect(left).toEqual(["Midterm"]);
    expect(writes.map(([, at]) => at)).toEqual([path("f"), path("e"), path("l")]);
    expect(undo.changed.map(({ id }) => id)).toEqual(["f"]);
  });

  it("writes nothing on a second try, and can still undo", async () => {
    const before = new Map<string, DocumentData>();
    const first = await applyCourseUpdate(user, "fall", plan, before);
    applied();
    writes = [];

    const second = await applyCourseUpdate(user, "fall", plan, before);

    expect(writes).toEqual([]);
    const strip = ({ changed, ...rest }: typeof first.undo) => ({
      ...rest,
      changed: changed.map((change) => ({ ...change, replacementId: "" })),
    });
    expect(strip(second.undo)).toEqual(strip(first.undo));
  });

  it("puts everything back, a first date under a new ID", async () => {
    const { undo } = await applyCourseUpdate(user, "fall", plan, new Map());
    applied();
    writes = [];

    const { left } = await undoCourseUpdate(user, "fall", undo);

    expect(left).toEqual([]);
    const replacement = path(undo.changed[1].replacementId);
    expect(writes).toStrictEqual([
      ["update", path("m"), { dueDate: "2026-11-02", weight: 15, updatedAt: SERVER_TIME }],
      ["set", replacement, { ...final, updatedAt: SERVER_TIME }],
      ["delete", path("f")],
      ["delete", path("e")],
      ["set", path("l"), lab],
    ]);
  });

  it("rejects when the transaction is refused", async () => {
    const refused = new Error("permission-denied");
    vi.mocked(runTransaction).mockRejectedValueOnce(refused);
    await expect(applyCourseUpdate(user, "fall", plan, new Map())).rejects.toBe(refused);
  });
});
