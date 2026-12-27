import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCountFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  writeBatch,
  type AggregateQuerySnapshot,
  type QuerySnapshot,
  type WriteBatch,
} from "firebase/firestore";
import {
  countAssessments,
  createSemester,
  deleteSemester,
  renameSemester,
  saveOnboardingSemester,
  saveSemesterOrder,
} from "./semesterWrites";
import { settle } from "./pendingWrites";

vi.mock("../lib/firestore", () => ({
  db: { kind: "mock-db" },
}));

vi.mock("./pendingWrites", () => ({
  settle: vi.fn((write: Promise<void>) => write.then(() => "saved")),
}));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join("/") })),
  doc: vi.fn((first: unknown, ...segments: string[]) => {
    if (segments.length === 0) {
      const col = first as { path: string };
      return { id: "sem-new", path: `${col.path}/sem-new` };
    }
    return { id: segments[segments.length - 1], path: segments.join("/") };
  }),
  getCountFromServer: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromServer: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
}));

interface MockDoc {
  id: string;
  ref: { path: string };
  data: () => Record<string, unknown>;
}

const makeDoc = (path: string, data: Record<string, unknown> = {}): MockDoc => ({
  id: path.split("/").pop() ?? path,
  ref: { path },
  data: () => data,
});

const snapshotOf = (docs: MockDoc[]): QuerySnapshot => ({ docs }) as unknown as QuerySnapshot;

describe("semesterWrites", () => {
  const NOW = new Date(2026, 8, 1, 10, 0);
  let batch: {
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    commit: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.clearAllMocks();

    batch = {
      update: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(writeBatch).mockReturnValue(batch as unknown as WriteBatch);
    vi.mocked(setDoc).mockResolvedValue(undefined);
    vi.mocked(updateDoc).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("createSemester", () => {
    it("writes the trimmed name, createdAt and next order, and returns the new ID", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([
          makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 2 }),
          makeDoc("users/u1/semesters/legacy", { name: "Summer 2025" }),
        ]),
      );

      const id = await createSemester("u1", "  Winter 2027  ");

      expect(id).toBe("sem-new");
      expect(setDoc).toHaveBeenCalledWith(
        { id: "sem-new", path: "users/u1/semesters/sem-new" },
        { name: "Winter 2027", createdAt: NOW, order: 3 },
      );
    });

    it("starts at order 0 when there are no semesters yet", async () => {
      vi.mocked(getDocs).mockResolvedValue(snapshotOf([]));

      await createSemester("u1", "Fall 2026");

      expect(setDoc).toHaveBeenCalledWith(
        { id: "sem-new", path: "users/u1/semesters/sem-new" },
        { name: "Fall 2026", createdAt: NOW, order: 0 },
      );
    });

    it("says when the new semester is only on the device", async () => {
      vi.mocked(getDocs).mockResolvedValue(snapshotOf([]));
      vi.mocked(settle).mockResolvedValueOnce("waiting");
      const onWaiting = vi.fn();

      expect(await createSemester("u1", "Fall 2026", onWaiting)).toBe("sem-new");

      expect(onWaiting).toHaveBeenCalledOnce();
    });

    it("says nothing when the server has the new semester", async () => {
      vi.mocked(getDocs).mockResolvedValue(snapshotOf([]));
      const onWaiting = vi.fn();

      await createSemester("u1", "Fall 2026", onWaiting);

      expect(onWaiting).not.toHaveBeenCalled();
    });

    it("returns null and writes nothing when the name is taken", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 0 })]),
      );

      const id = await createSemester("u1", "  fall 2026 ");

      expect(id).toBeNull();
      expect(setDoc).not.toHaveBeenCalled();
    });
  });

  describe("renameSemester", () => {
    it("updates the trimmed name and updatedAt, and returns true", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([
          makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 0 }),
          makeDoc("users/u1/semesters/winter", { name: "Winter 2027", order: 1 }),
        ]),
      );

      const ok = await renameSemester("u1", "fall", "  FALL 2026  ");

      expect(ok).toBe(true);
      expect(updateDoc).toHaveBeenCalledWith(
        { id: "fall", path: "users/u1/semesters/fall" },
        { name: "FALL 2026", updatedAt: NOW },
      );
    });

    it("returns false and writes nothing when another semester has the name", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([
          makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 0 }),
          makeDoc("users/u1/semesters/winter", { name: "Winter 2027", order: 1 }),
        ]),
      );

      const ok = await renameSemester("u1", "fall", "winter 2027");

      expect(ok).toBe(false);
      expect(updateDoc).not.toHaveBeenCalled();
    });
  });

  describe("saveOnboardingSemester", () => {
    it("creates the semester with the trimmed name when there is no created ID", async () => {
      vi.mocked(getDocs).mockResolvedValue(snapshotOf([]));

      const id = await saveOnboardingSemester("u1", "  Fall 2026  ");

      expect(id).toBe("sem-new");
      expect(setDoc).toHaveBeenCalledWith(
        { id: "sem-new", path: "users/u1/semesters/sem-new" },
        { name: "Fall 2026", createdAt: NOW, order: 0 },
      );
      expect(updateDoc).not.toHaveBeenCalled();
    });

    it("renames the semester and returns the same ID when the name changed", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "Fal 2026", order: 0 })]),
      );

      const id = await saveOnboardingSemester("u1", "  Fall 2026  ", "fall", "Fal 2026");

      expect(id).toBe("fall");
      expect(updateDoc).toHaveBeenCalledWith(
        { id: "fall", path: "users/u1/semesters/fall" },
        { name: "Fall 2026", updatedAt: NOW },
      );
      expect(setDoc).not.toHaveBeenCalled();
    });

    it("skips reads and writes when the trimmed name matches the saved name", async () => {
      const id = await saveOnboardingSemester("u1", "  Fall 2026  ", "fall", "Fall 2026");

      expect(id).toBe("fall");
      expect(getDocs).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
    });

    it("writes a case-only change", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "fall 2026", order: 0 })]),
      );

      const id = await saveOnboardingSemester("u1", "Fall 2026", "fall", "fall 2026");

      expect(id).toBe("fall");
      expect(updateDoc).toHaveBeenCalledWith(
        { id: "fall", path: "users/u1/semesters/fall" },
        { name: "Fall 2026", updatedAt: NOW },
      );
      expect(setDoc).not.toHaveBeenCalled();
    });

    it("returns null and writes nothing when another semester has the name", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([
          makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 0 }),
          makeDoc("users/u1/semesters/winter", { name: "Winter 2027", order: 1 }),
        ]),
      );

      const id = await saveOnboardingSemester("u1", "winter 2027", "fall", "Fall 2026");

      expect(id).toBeNull();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
    });

    it("rejects with the same error and does not create a replacement when updateDoc rejects", async () => {
      const writeError = new Error("not-found");
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "Fal 2026", order: 0 })]),
      );
      vi.mocked(updateDoc).mockRejectedValueOnce(writeError);

      await expect(saveOnboardingSemester("u1", "Fall 2026", "fall", "Fal 2026")).rejects.toBe(
        writeError,
      );
      expect(setDoc).not.toHaveBeenCalled();
    });
  });

  describe("saveSemesterOrder", () => {
    it("updates each semester's order and updatedAt in one batch", async () => {
      await saveSemesterOrder("u1", ["winter", "fall", "summer"]);

      expect(batch.update).toHaveBeenCalledTimes(3);
      expect(batch.update).toHaveBeenNthCalledWith(
        1,
        { id: "winter", path: "users/u1/semesters/winter" },
        { order: 0, updatedAt: NOW },
      );
      expect(batch.update).toHaveBeenNthCalledWith(
        2,
        { id: "fall", path: "users/u1/semesters/fall" },
        { order: 1, updatedAt: NOW },
      );
      expect(batch.update).toHaveBeenNthCalledWith(
        3,
        { id: "summer", path: "users/u1/semesters/summer" },
        { order: 2, updatedAt: NOW },
      );
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });
  });

  describe("countAssessments", () => {
    it("returns the server count for the semester's assessments collection", async () => {
      vi.mocked(getCountFromServer).mockResolvedValueOnce({
        data: () => ({ count: 24 }),
      } as unknown as AggregateQuerySnapshot<{ count: never }>);

      const count = await countAssessments("u1", "fall");

      expect(count).toBe(24);
      expect(getCountFromServer).toHaveBeenCalledWith({
        path: "users/u1/semesters/fall/assessments",
      });
    });

    it("rejects with the same error when the read fails", async () => {
      const readError = new Error("unavailable");
      vi.mocked(getCountFromServer).mockRejectedValueOnce(readError);

      await expect(countAssessments("u1", "fall")).rejects.toBe(readError);
    });
  });

  describe("deleteSemester", () => {
    it("reads from the server and deletes the semester, its assessments and its coursePreferences in one batch", async () => {
      const a1 = makeDoc("users/u1/semesters/fall/assessments/a1");
      const a2 = makeDoc("users/u1/semesters/fall/assessments/a2");
      const p1 = makeDoc("users/u1/semesters/fall/coursePreferences/CIS 3760");
      const p2 = makeDoc("users/u1/semesters/fall/coursePreferences/%MATH%2FSTAT 2050");

      vi.mocked(getDocsFromServer)
        .mockResolvedValueOnce(snapshotOf([a1, a2]))
        .mockResolvedValueOnce(snapshotOf([p1, p2]));

      await deleteSemester("u1", "fall");

      expect(getDocsFromServer).toHaveBeenCalledWith({
        path: "users/u1/semesters/fall/assessments",
      });
      expect(getDocsFromServer).toHaveBeenCalledWith({
        path: "users/u1/semesters/fall/coursePreferences",
      });
      expect(batch.delete).toHaveBeenCalledTimes(5);
      expect(batch.delete).toHaveBeenCalledWith({ id: "fall", path: "users/u1/semesters/fall" });
      expect(batch.delete).toHaveBeenCalledWith(a1.ref);
      expect(batch.delete).toHaveBeenCalledWith(a2.ref);
      expect(batch.delete).toHaveBeenCalledWith(p1.ref);
      expect(batch.delete).toHaveBeenCalledWith(p2.ref);
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });

    it("runs beforeDelete after both reads and before commit", async () => {
      const events: string[] = [];
      vi.mocked(getDocsFromServer).mockImplementation(async (ref) => {
        events.push(`read:${(ref as unknown as { path: string }).path}`);
        return snapshotOf([]);
      });
      batch.commit.mockImplementation(async () => {
        events.push("commit");
      });

      await deleteSemester("u1", "fall", async () => {
        events.push("beforeDelete");
      });

      expect(events).toEqual([
        "read:users/u1/semesters/fall/assessments",
        "read:users/u1/semesters/fall/coursePreferences",
        "beforeDelete",
        "commit",
      ]);
    });

    it("calls neither beforeDelete nor commit when a server read fails", async () => {
      const readError = new Error("offline");
      vi.mocked(getDocsFromServer)
        .mockResolvedValueOnce(snapshotOf([]))
        .mockRejectedValueOnce(readError);
      const beforeDelete = vi.fn();

      await expect(deleteSemester("u1", "fall", beforeDelete)).rejects.toBe(readError);

      expect(beforeDelete).not.toHaveBeenCalled();
      expect(batch.delete).not.toHaveBeenCalled();
      expect(batch.commit).not.toHaveBeenCalled();
    });
  });
});
