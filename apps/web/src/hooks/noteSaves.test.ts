import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_DELAY_MS } from "./assessmentSaveQueue";
import { createNoteSaves, type OpenedNote } from "./noteSaves";

type Saved = { notes?: string | null; updatedAt?: unknown } | undefined;

interface PendingWrite {
  path: string;
  notes: string | null;
  accept: () => void;
  refuse: () => void;
}

interface PendingRead {
  path: string;
  found: (saved: Saved) => void;
  fail: () => void;
}

const lab: OpenedNote = {
  semesterId: "s1",
  assessmentId: "a1",
  name: "Lab 1",
  courseName: "CIS 3760",
  savedNotes: null,
};
const quiz: OpenedNote = {
  semesterId: "s1",
  assessmentId: "a2",
  name: "Quiz 1",
  courseName: "MATH 1200",
  savedNotes: null,
};

function setup() {
  const writes: PendingWrite[] = [];
  const reads: PendingRead[] = [];
  const saves = createNoteSaves({
    read: (path) =>
      new Promise<Saved>((resolve, reject) => {
        reads.push({ path, found: resolve, fail: () => reject(new Error("unavailable")) });
      }),
    write: (path, notes) =>
      new Promise<void>((resolve, reject) => {
        writes.push({
          path,
          notes,
          accept: resolve,
          refuse: () => reject(new Error("permission-denied")),
        });
      }),
    onChange: () => {},
  });

  const settle = async (fn: () => void) => {
    fn();
    await vi.advanceTimersByTimeAsync(0);
  };

  /** A note typed, closed and refused, as the notice finds it. */
  const refuseClosed = async (path: string, opened: OpenedNote, text: string) => {
    saves.open(path, opened);
    saves.edit(path, text);
    saves.close(path);
    await settle(writes[writes.length - 1].refuse);
  };

  return { saves, writes, reads, settle, refuseClosed };
}

describe("createNoteSaves", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("lists a note whose save is refused after it closes", async () => {
    const { saves, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Ask about 7</p>");

    expect(saves.state().refused).toEqual([
      expect.objectContaining({
        name: "Lab 1",
        courseName: "CIS 3760",
        notes: "<p>Ask about 7</p>",
        isSaving: false,
      }),
    ]);
  });

  it("writes the last words on close without waiting for the delay or the answer", () => {
    const { saves, writes } = setup();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Pens</p>");
    saves.close("p1");

    expect(writes.map(({ notes }) => notes)).toEqual(["<p>Pens</p>"]);
    expect(saves.state().refused).toEqual([]);
  });

  it("says nothing about a note saved after it closes", async () => {
    const { saves, writes, settle } = setup();
    const before = saves.state();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Pens</p>");
    saves.close("p1");
    await settle(writes[0].accept);

    expect(saves.state()).toBe(before);
    expect(saves.statusOf("p1")).toBe("idle");
  });

  it("leaves a refusal to the open editor until it closes", async () => {
    const { saves, writes, settle } = setup();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Pens</p>");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    await settle(writes[0].refuse);

    expect(saves.state().refused).toEqual([]);
    expect(saves.statusOf("p1")).toBe("error");

    saves.close("p1");
    expect(saves.state().refused).toHaveLength(1);
  });

  it("hands a refused note back to its editor when reopened", async () => {
    const { saves, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Pens</p>");
    saves.open("p1", lab);

    expect(saves.state().refused).toEqual([]);
    expect(saves.statusOf("p1")).toBe("error");

    saves.close("p1");
    expect(saves.state().refused).toHaveLength(1);
  });

  it("lists nothing while a write waits offline, and lists it when refused later", async () => {
    const { saves, writes, settle } = setup();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Pens</p>");
    saves.close("p1");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(saves.state().refused).toEqual([]);

    await settle(writes[0].refuse);
    expect(saves.state().refused).toHaveLength(1);
  });

  it("writes only the newest text when an old save is refused late", async () => {
    const { saves, writes, settle } = setup();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Old</p>");
    saves.close("p1");
    saves.open("p1", lab);
    saves.edit("p1", "<p>New</p>");
    await settle(writes[0].refuse);
    saves.close("p1");
    await settle(writes[1].accept);

    expect(saves.state().refused).toEqual([]);
    expect(writes.map(({ notes }) => notes)).toEqual(["<p>Old</p>", "<p>New</p>"]);
  });

  it("tries again once, even when asked twice, and says it was saved", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Pens</p>");
    saves.retry();
    saves.retry();
    expect(saves.state().refused[0].isSaving).toBe(true);
    await settle(() => reads[0].found({ notes: null }));
    await settle(writes[1].accept);

    expect(reads).toHaveLength(1);
    expect(writes).toHaveLength(2);
    expect(writes[1].notes).toBe("<p>Pens</p>");
    expect(saves.state()).toEqual({ refused: [], isSaved: true });
  });

  it("keeps a note listed when trying again is refused too", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Pens</p>");
    saves.retry();
    await settle(() => reads[0].found({ notes: null }));
    await settle(writes[1].refuse);

    expect(saves.state().refused).toHaveLength(1);
    expect(saves.state().refused[0].isSaving).toBe(false);
    expect(saves.state().isSaved).toBe(false);
  });

  it("keeps a note saved elsewhere since, ahead of the student's", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Mine</p>");
    saves.retry();
    await settle(() =>
      reads[0].found({ notes: "<p>Theirs</p>", updatedAt: new Date(2026, 9, 15, 13, 0) }),
    );

    expect(writes[1].notes).toBe("<p>Theirs</p><p>Mine</p>");
  });

  it("drops a retry that is overtaken by newer typing", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Old</p>");
    saves.retry();
    saves.open("p1", lab);
    vi.advanceTimersByTime(1);
    saves.edit("p1", "<p>New</p>");
    await settle(() => reads[0].found({ notes: null }));
    expect(writes).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(writes.map(({ notes }) => notes)).toEqual(["<p>Old</p>", "<p>New</p>"]);
  });

  it("forgets a note whose assessment is gone when trying again", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Pens</p>");
    saves.retry();
    await settle(() => reads[0].found(undefined));

    expect(writes).toHaveLength(1);
    expect(saves.state()).toEqual({ refused: [], isSaved: false });
    expect(saves.hasRefused()).toBe(false);
  });

  it("keeps a note it can't read, without writing", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>Pens</p>");
    saves.retry();
    await settle(reads[0].fail);

    expect(writes).toHaveLength(1);
    expect(saves.state().refused).toHaveLength(1);
  });

  it("keeps the notes that are still refused, and says saved only once all are", async () => {
    const { saves, writes, reads, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>One</p>");
    await refuseClosed("p2", quiz, "<p>Two</p>");
    saves.retry();
    await settle(() => reads[0].found({ notes: null }));
    await settle(() => reads[1].found({ notes: null }));
    await settle(writes[2].accept);

    expect(saves.state().refused.map(({ name }) => name)).toEqual(["Quiz 1"]);
    expect(saves.state().isSaved).toBe(false);

    await settle(writes[3].accept);
    expect(saves.state()).toEqual({ refused: [], isSaved: true });
  });

  it("drops only the deleted assessment's note, and ignores its late refusal", async () => {
    const { saves, writes, settle, refuseClosed } = setup();

    await refuseClosed("p1", lab, "<p>One</p>");
    await refuseClosed("p2", { ...lab, semesterId: "s2" }, "<p>Other term</p>");
    saves.open("p3", quiz);
    saves.edit("p3", "<p>Two</p>");
    saves.close("p3");

    saves.drop("s1", ["a1", "a2"]);
    await settle(writes[2].refuse);

    expect(saves.state().refused.map(({ semesterId }) => semesterId)).toEqual(["s2"]);
  });

  it("knows of a refused note with its editor open, and flushes what waits in one", async () => {
    const { saves, writes, settle } = setup();

    saves.open("p1", lab);
    saves.edit("p1", "<p>Pens</p>");
    expect(saves.hasRefused()).toBe(false);
    saves.flush();
    expect(writes).toHaveLength(1);
    await settle(writes[0].refuse);

    expect(saves.hasRefused()).toBe(true);
  });
});
