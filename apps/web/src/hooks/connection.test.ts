import { afterEach, describe, expect, it, vi } from "vitest";
import { answerInTime, OUT_OF_REACH_MS, whenOutOfReach } from "./connection";

const stubBrowser = (onLine: boolean) => {
  const listeners = new Set<() => void>();
  vi.stubGlobal("navigator", { onLine });
  vi.stubGlobal("window", {
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "offline") listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "offline") listeners.delete(listener);
    }),
  });
  return {
    goOffline: () => {
      for (const listener of [...listeners]) listener();
    },
    listenerCount: () => listeners.size,
  };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("whenOutOfReach", () => {
  it("resolves at once when already offline", async () => {
    stubBrowser(false);
    const controller = new AbortController();

    await expect(whenOutOfReach(controller.signal)).resolves.toBeUndefined();
  });

  it("resolves when the browser goes offline", async () => {
    vi.useFakeTimers();
    const browser = stubBrowser(true);
    const controller = new AbortController();
    let resolved = false;

    const waiting = whenOutOfReach(controller.signal).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);

    browser.goOffline();
    await waiting;
    expect(resolved).toBe(true);
    expect(browser.listenerCount()).toBe(0);
  });

  it("resolves after 10 seconds when online", async () => {
    vi.useFakeTimers();
    const browser = stubBrowser(true);
    const controller = new AbortController();
    let resolved = false;

    const waiting = whenOutOfReach(controller.signal).then(() => {
      resolved = true;
    });

    await vi.advanceTimersByTimeAsync(OUT_OF_REACH_MS - 1);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(resolved).toBe(true);
    expect(browser.listenerCount()).toBe(0);
  });

  it("never resolves after the signal aborts", async () => {
    vi.useFakeTimers();
    const browser = stubBrowser(true);
    const controller = new AbortController();
    let resolved = false;

    void whenOutOfReach(controller.signal).then(() => {
      resolved = true;
    });

    controller.abort();
    browser.goOffline();
    await vi.advanceTimersByTimeAsync(OUT_OF_REACH_MS * 2);

    expect(resolved).toBe(false);
    expect(browser.listenerCount()).toBe(0);
  });

  it("never resolves when the signal is already aborted, even offline", async () => {
    stubBrowser(false);
    const controller = new AbortController();
    controller.abort();
    let resolved = false;

    void whenOutOfReach(controller.signal).then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(resolved).toBe(false);
  });
});

describe("answerInTime", () => {
  it("gives back the answer and leaves no timer", async () => {
    vi.useFakeTimers();

    await expect(answerInTime(Promise.resolve("saved"))).resolves.toBe("saved");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a rejection through", async () => {
    vi.useFakeTimers();
    const refusal = { code: "permission-denied" };

    await expect(answerInTime(Promise.reject(refusal))).rejects.toBe(refusal);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects as unavailable at the limit and not before", async () => {
    vi.useFakeTimers();
    let failure: unknown;

    void answerInTime(new Promise(() => {})).catch((error) => {
      failure = error;
    });

    await vi.advanceTimersByTimeAsync(OUT_OF_REACH_MS - 1);
    expect(failure).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(failure).toMatchObject({ code: "unavailable" });
  });

  it("waits for the answer when the browser says it is offline", async () => {
    stubBrowser(false);

    await expect(answerInTime(Promise.resolve("saved"))).resolves.toBe("saved");
  });
});
