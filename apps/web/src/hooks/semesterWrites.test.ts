import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addDoc,
  getDocs,
  updateDoc,
  writeBatch,
  type DocumentReference,
  type QuerySnapshot,
  type WriteBatch,
} from "firebase/firestore";
import {
  createSemester,
  deleteSemester,
  renameSemester,
  saveOnboardingSemester,
  saveSemesterOrder,
} from "./semesterWrites";

vi.mock("../lib/firestore", () => ({
  db: { kind: "mock-db" },
}));

vi.mock("firebase/firestore", () => ({
  addDoc: vi.fn(),
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join("/") })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join("/") })),
  getDocs: vi.fn(),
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
    vi.mocked(addDoc).mockResolvedValue({ id: "sem-new" } as unknown as DocumentReference);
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
      expect(addDoc).toHaveBeenCalledWith(
        { path: "users/u1/semesters" },
        { name: "Winter 2027", createdAt: NOW, order: 3 },
      );
    });

    it("starts at order 0 when there are no semesters yet", async () => {
      vi.mocked(getDocs).mockResolvedValue(snapshotOf([]));

      await createSemester("u1", "Fall 2026");

      expect(addDoc).toHaveBeenCalledWith(
        { path: "users/u1/semesters" },
        { name: "Fall 2026", createdAt: NOW, order: 0 },
      );
    });

    it("returns null and writes nothing when the name is taken", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "Fall 2026", order: 0 })]),
      );

      const id = await createSemester("u1", "  fall 2026 ");

      expect(id).toBeNull();
      expect(addDoc).not.toHaveBeenCalled();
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
        { path: "users/u1/semesters/fall" },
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
      expect(addDoc).toHaveBeenCalledWith(
        { path: "users/u1/semesters" },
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
        { path: "users/u1/semesters/fall" },
        { name: "Fall 2026", updatedAt: NOW },
      );
      expect(addDoc).not.toHaveBeenCalled();
    });

    it("skips reads and writes when the trimmed name matches the saved name", async () => {
      const id = await saveOnboardingSemester("u1", "  Fall 2026  ", "fall", "Fall 2026");

      expect(id).toBe("fall");
      expect(getDocs).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(addDoc).not.toHaveBeenCalled();
    });

    it("writes a case-only change", async () => {
      vi.mocked(getDocs).mockResolvedValue(
        snapshotOf([makeDoc("users/u1/semesters/fall", { name: "fall 2026", order: 0 })]),
      );

      const id = await saveOnboardingSemester("u1", "Fall 2026", "fall", "fall 2026");

      expect(id).toBe("fall");
      expect(updateDoc).toHaveBeenCalledWith(
        { path: "users/u1/semesters/fall" },
        { name: "Fall 2026", updatedAt: NOW },
      );
      expect(addDoc).not.toHaveBeenCalled();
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
      expect(addDoc).not.toHaveBeenCalled();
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
      expect(addDoc).not.toHaveBeenCalled();
    });
  });

  describe("saveSemesterOrder", () => {
    it("updates each semester's order in one batch", async () => {
      await saveSemesterOrder("u1", ["winter", "fall", "summer"]);

      expect(batch.update).toHaveBeenCalledTimes(3);
      expect(batch.update).toHaveBeenNthCalledWith(
        1,
        { path: "users/u1/semesters/winter" },
        { order: 0 },
      );
      expect(batch.update).toHaveBeenNthCalledWith(
        2,
        { path: "users/u1/semesters/fall" },
        { order: 1 },
      );
      expect(batch.update).toHaveBeenNthCalledWith(
        3,
        { path: "users/u1/semesters/summer" },
        { order: 2 },
      );
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });
  });

  describe("deleteSemester", () => {
    it("deletes the semester, its assessments and its coursePreferences in one batch", async () => {
      const a1 = makeDoc("users/u1/semesters/fall/assessments/a1");
      const a2 = makeDoc("users/u1/semesters/fall/assessments/a2");
      const p1 = makeDoc("users/u1/semesters/fall/coursePreferences/CIS 3760");
      const p2 = makeDoc("users/u1/semesters/fall/coursePreferences/%MATH%2FSTAT 2050");

      vi.mocked(getDocs)
        .mockResolvedValueOnce(snapshotOf([a1, a2]))
        .mockResolvedValueOnce(snapshotOf([p1, p2]));

      await deleteSemester("u1", "fall");

      expect(getDocs).toHaveBeenCalledWith({ path: "users/u1/semesters/fall/assessments" });
      expect(getDocs).toHaveBeenCalledWith({ path: "users/u1/semesters/fall/coursePreferences" });
      expect(batch.delete).toHaveBeenCalledTimes(5);
      expect(batch.delete).toHaveBeenCalledWith({ path: "users/u1/semesters/fall" });
      expect(batch.delete).toHaveBeenCalledWith(a1.ref);
      expect(batch.delete).toHaveBeenCalledWith(a2.ref);
      expect(batch.delete).toHaveBeenCalledWith(p1.ref);
      expect(batch.delete).toHaveBeenCalledWith(p2.ref);
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });

    it("runs beforeDelete after both reads and before commit", async () => {
      const events: string[] = [];
      vi.mocked(getDocs).mockImplementation(async (ref) => {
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

    it("calls neither beforeDelete nor commit when a read fails", async () => {
      const readError = new Error("offline");
      vi.mocked(getDocs).mockResolvedValueOnce(snapshotOf([])).mockRejectedValueOnce(readError);
      const beforeDelete = vi.fn();

      await expect(deleteSemester("u1", "fall", beforeDelete)).rejects.toBe(readError);

      expect(beforeDelete).not.toHaveBeenCalled();
      expect(batch.commit).not.toHaveBeenCalled();
    });
  });
});
