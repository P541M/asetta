import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaveQueue, SAVE_DELAY_MS, type SaveQueueState } from "./assessmentSaveQueue";

interface Fields {
  mark?: number | null;
  weight?: number;
}

interface PendingWrite {
  fields: Fields;
  accept: () => void;
  refuse: (message?: string) => void;
}

function setup() {
  let state: SaveQueueState<Fields> = { status: "idle", refused: {} };
  const writes: PendingWrite[] = [];
  const queue = createSaveQueue<Fields>((next) => {
    state = next;
  });

  const write = (fields: Fields) =>
    new Promise<void>((resolve, reject) => {
      writes.push({
        fields: { ...fields },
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
    queue,
    writes,
    write,
    settle,
    state: () => state,
  };
}

describe("createSaveQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("merges edits within the delay into one write and returns to idle after 2 seconds", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 8 }, write);
    vi.advanceTimersByTime(300);
    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(300);
    queue.add("a1", { weight: 20 }, write);
    expect(writes).toHaveLength(0);

    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(1);
    expect(writes[0].fields).toEqual({ mark: 85, weight: 20 });
    expect(state()).toEqual({ status: "saving", refused: {} });

    await settle(() => writes[0].accept());
    expect(state()).toEqual({ status: "saved", refused: {} });

    vi.advanceTimersByTime(2000);
    expect(state()).toEqual({ status: "idle", refused: {} });
  });

  it("keeps a refused assessment in error after another assessment saves", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());
    expect(state()).toEqual({ status: "error", refused: { a1: { mark: 85 } } });

    queue.add("a2", { mark: 60 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[1].accept());
    expect(state()).toEqual({ status: "error", refused: { a1: { mark: 85 } } });
  });

  it("ignores a second retry while saving, keeps refused fields until saved, then clears", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.retry();
    queue.retry();
    expect(writes).toHaveLength(2);
    expect(state()).toEqual({ status: "saving", refused: { a1: { mark: 85 } } });

    await settle(() => writes[1].refuse());
    expect(state()).toEqual({ status: "error", refused: { a1: { mark: 85 } } });

    queue.retry();
    expect(writes).toHaveLength(3);
    await settle(() => writes[2].accept());
    expect(state()).toEqual({ status: "saved", refused: {} });
  });

  it("retries every refused assessment and leaves only the one still refused", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    queue.add("a2", { mark: 70 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => {
      writes[0].refuse();
      writes[1].refuse();
    });
    expect(state()).toEqual({
      status: "error",
      refused: { a1: { mark: 85 }, a2: { mark: 70 } },
    });

    queue.retry();
    expect(writes).toHaveLength(4);
    await settle(() => {
      writes[2].accept();
      writes[3].refuse();
    });
    expect(state()).toEqual({ status: "error", refused: { a2: { mark: 70 } } });
  });

  it("sends a previously refused field alongside a newly edited field and clears both on success", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.add("a1", { weight: 20 }, write);
    expect(state().refused).toEqual({ a1: { mark: 85, weight: 20 } });

    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes[1].fields).toEqual({ mark: 85, weight: 20 });

    await settle(() => writes[1].accept());
    expect(state()).toEqual({ status: "saved", refused: {} });
  });

  it("writes the newer value once and cancels its delay when retried before the delay ends", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.add("a1", { mark: 90 }, write);
    queue.retry();
    expect(writes).toHaveLength(2);
    expect(writes[1].fields).toEqual({ mark: 90 });

    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(2);

    await settle(() => writes[1].accept());
    expect(state()).toEqual({ status: "saved", refused: {} });
  });

  it("ignores a refused in-flight save once a newer edit merges over it", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    queue.add("a1", { weight: 20 }, write);

    await settle(() => writes[0].refuse());
    expect(state()).toEqual({ status: "saving", refused: {} });

    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes[1].fields).toEqual({ mark: 85, weight: 20 });

    await settle(() => writes[1].refuse());
    expect(state()).toEqual({ status: "error", refused: { a1: { mark: 85, weight: 20 } } });
  });

  it("keeps the newer refused value when an older in-flight save succeeds first", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    queue.add("a1", { mark: 90 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(2);

    await settle(() => writes[0].accept());
    expect(state()).toEqual({ status: "saving", refused: {} });

    await settle(() => writes[1].refuse());
    expect(state()).toEqual({ status: "error", refused: { a1: { mark: 90 } } });
  });

  it("drops refused, saving, and waiting edits for removed assessments and ignores late refusals", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.add("a2", { mark: 70 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);

    queue.add("a3", { mark: 60 }, write);

    queue.keepOnly(new Set());
    expect(state()).toEqual({ status: "idle", refused: {} });

    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(2);

    await settle(() => writes[1].refuse());
    expect(state()).toEqual({ status: "idle", refused: {} });
  });

  it("flushes only edits still waiting for their delay, not already refused ones", async () => {
    const { queue, writes, write, settle } = setup();

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.add("a2", { mark: 60 }, write);
    queue.flush();
    expect(writes).toHaveLength(2);
    expect(writes[1].fields).toEqual({ mark: 60 });
  });

  it("ignores an empty edit for a new assessment, but re-queues a refused assessment", async () => {
    const { queue, writes, write, settle, state } = setup();

    queue.add("a1", {}, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(0);

    queue.add("a1", { mark: 85 }, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    await settle(() => writes[0].refuse());

    queue.add("a1", {}, write);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(writes).toHaveLength(2);
    expect(writes[1].fields).toEqual({ mark: 85 });

    await settle(() => writes[1].accept());
    expect(state()).toEqual({ status: "saved", refused: {} });
  });
});
