import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeleteUndo, isOnlyWayBack, type DeletedDoc, type DeleteNotice } from "./deleteUndo";

interface PendingRestore {
  docs: DeletedDoc[];
  accept: () => void;
  refuse: (message?: string) => void;
}

function setup() {
  let notice: DeleteNotice | null = null;
  const restores: PendingRestore[] = [];
  const store = createDeleteUndo((next) => {
    notice = next;
  });

  const restore = (docs: DeletedDoc[]) =>
    new Promise<void>((resolve, reject) => {
      restores.push({
        docs: docs.map((doc) => ({ id: doc.id, data: { ...doc.data } })),
        accept: resolve,
        refuse: (message = "permission-denied") => reject(new Error(message)),
      });
    });

  const settle = async (fn: () => void) => {
    fn();
    await Promise.resolve();
    await Promise.resolve();
  };

  return {
    store,
    restores,
    restore,
    settle,
    notice: () => notice,
  };
}

describe("createDeleteUndo", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows an error with Try again when an undo is refused", async () => {
    const { store, restores, restore, settle, notice } = setup();

    store.deleted([{ id: "a1", data: { assignmentName: "Midterm" } }], "Midterm", restore);
    void store.undo();
    await settle(() => restores[0].refuse());

    const current = notice();
    expect(current).not.toBeNull();
    expect(current?.isError).toBe(true);
    expect(current?.action).toBe("Try again");
    expect(current?.message).toContain("Midterm");
    expect(isOnlyWayBack(current!)).toBe(true);
  });

  it("restores the same assessments, marks and notes on the second try and clears the notice", async () => {
    const { store, restores, restore, settle, notice } = setup();
    const docs: DeletedDoc[] = [
      { id: "a1", data: { assignmentName: "Midterm", mark: 88, notes: "Chapters 1 to 4" } },
      { id: "a2", data: { assignmentName: "Lab 2", mark: 95, notes: "Submitted early" } },
    ];

    store.deleted(docs, "2 assessments", restore);
    void store.undo();
    await settle(() => restores[0].refuse());

    void store.undo();
    expect(restores).toHaveLength(2);
    expect(restores[1].docs).toEqual(docs);

    await settle(() => restores[1].accept());
    expect(notice()).toBeNull();
  });

  it("sends one restore on two quick presses, both on the first try and on a retry", async () => {
    const { store, restores, restore, settle } = setup();
    const docs: DeletedDoc[] = [{ id: "a1", data: { assignmentName: "Midterm" } }];

    store.deleted(docs, "Midterm", restore);
    void store.undo();
    void store.undo();
    expect(restores).toHaveLength(1);

    await settle(() => restores[0].refuse());

    void store.undo();
    void store.undo();
    expect(restores).toHaveLength(2);

    await settle(() => restores[1].accept());
  });

  it("drops the copy when a deleted notice or refused undo is dismissed", async () => {
    const { store, restores, restore, settle, notice } = setup();

    store.deleted([{ id: "a1", data: { assignmentName: "Midterm" } }], "Midterm", restore);
    store.dismiss();
    expect(notice()).toBeNull();
    await store.undo();
    expect(restores).toHaveLength(0);

    store.deleted([{ id: "a2", data: { assignmentName: "Lab 1" } }], "Lab 1", restore);
    void store.undo();
    await settle(() => restores[0].refuse());
    store.dismiss();
    expect(notice()).toBeNull();
    await store.undo();
    expect(restores).toHaveLength(1);
  });

  it("hides the notice when dismissed during a restore, staying hidden on success and returning on refusal", async () => {
    const { store, restores, restore, settle, notice } = setup();
    const docs: DeletedDoc[] = [{ id: "a1", data: { assignmentName: "Midterm" } }];

    store.deleted(docs, "Midterm", restore);
    void store.undo();
    store.dismiss();
    expect(notice()).toBeNull();
    await settle(() => restores[0].accept());
    expect(notice()).toBeNull();

    store.deleted(docs, "Midterm", restore);
    void store.undo();
    store.dismiss();
    expect(notice()).toBeNull();
    await settle(() => restores[1].refuse());

    expect(notice()?.isError).toBe(true);
    expect(notice()?.action).toBe("Try again");

    void store.undo();
    expect(restores).toHaveLength(3);
    expect(restores[2].docs).toEqual(docs);
    await settle(() => restores[2].accept());
    expect(notice()).toBeNull();
  });

  it("replaces an older plain Undo offer when a new delete finishes", async () => {
    const { store, restores, restore, settle, notice } = setup();

    store.deleted([{ id: "a1", data: { assignmentName: "Midterm" } }], "Midterm", restore);
    store.deleted([{ id: "a2", data: { assignmentName: "Lab 1" } }], "Lab 1", restore);

    expect(notice()?.message).toContain("Lab 1");
    void store.undo();
    expect(restores[0].docs.map((doc) => doc.id)).toEqual(["a2"]);
    await settle(() => restores[0].accept());
    expect(notice()).toBeNull();
  });

  it("keeps a refused undo underneath a newer delete or failed delete", async () => {
    const { store, restores, restore, settle, notice } = setup();
    const firstDocs: DeletedDoc[] = [{ id: "a1", data: { assignmentName: "Midterm", mark: 82 } }];

    store.deleted(firstDocs, "Midterm", restore);
    void store.undo();
    await settle(() => restores[0].refuse());

    store.deleted([{ id: "a2", data: { assignmentName: "Lab 1" } }], "Lab 1", restore);
    expect(notice()?.message).toContain("Lab 1");
    store.dismiss();
    expect(notice()?.message).toContain("Midterm");
    expect(notice()?.action).toBe("Try again");

    store.deleteFailed();
    expect(notice()?.isError).toBe(true);
    expect(notice()?.action).toBeNull();
    store.dismiss();
    expect(notice()?.message).toContain("Midterm");
    expect(notice()?.action).toBe("Try again");

    void store.undo();
    expect(restores).toHaveLength(2);
    expect(restores[1].docs).toEqual(firstDocs);
    await settle(() => restores[1].accept());
    expect(notice()).toBeNull();
  });

  it("handles a delete that finishes during an undo for both outcomes without replacing the newer notice object", async () => {
    const { store, restores, restore, settle, notice } = setup();

    store.deleted([{ id: "a1", data: { assignmentName: "Midterm" } }], "Midterm", restore);
    void store.undo();
    store.deleted([{ id: "a2", data: { assignmentName: "Lab 1" } }], "Lab 1", restore);
    const newerOnSuccess = notice();
    await settle(() => restores[0].accept());
    expect(notice()).toBe(newerOnSuccess);
    store.dismiss();
    expect(notice()).toBeNull();

    store.deleted([{ id: "a3", data: { assignmentName: "Essay" } }], "Essay", restore);
    void store.undo();
    store.deleted([{ id: "a4", data: { assignmentName: "Quiz" } }], "Quiz", restore);
    const newerOnRefusal = notice();
    await settle(() => restores[1].refuse());
    expect(notice()).toBe(newerOnRefusal);

    store.dismiss();
    expect(notice()?.message).toContain("Essay");
    expect(notice()?.action).toBe("Try again");
  });

  it("leaves no older copy to restore when the same assessment is deleted again during its undo", async () => {
    const { store, restores, restore, settle, notice } = setup();

    store.deleted(
      [{ id: "a1", data: { assignmentName: "Midterm", mark: 80 } }],
      "Midterm",
      restore,
    );
    void store.undo();
    store.deleted(
      [{ id: "a1", data: { assignmentName: "Midterm", mark: 95 } }],
      "Midterm",
      restore,
    );
    await settle(() => restores[0].refuse());

    store.dismiss();
    expect(notice()).toBeNull();
    await store.undo();
    expect(restores).toHaveLength(1);
  });

  it("returns false from isOnlyWayBack for deleted, restoring and failed-delete notices", () => {
    const { store, restore, notice } = setup();

    store.deleted([{ id: "a1", data: { assignmentName: "Midterm" } }], "Midterm", restore);
    expect(isOnlyWayBack(notice()!)).toBe(false);

    void store.undo();
    expect(isOnlyWayBack(notice()!)).toBe(false);

    store.deleteFailed();
    expect(isOnlyWayBack(notice()!)).toBe(false);
  });
});
