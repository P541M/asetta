import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { runTransaction, updateDoc, type Transaction } from "firebase/firestore";
import { OUT_OF_REACH_MS } from "./connection";
import { skipOnboarding } from "./userDocWrites";

vi.mock("firebase/auth", () => ({
  updateProfile: vi.fn(),
}));

vi.mock("../lib/firestore", () => ({
  db: { kind: "mock-db" },
  getUserDocRef: vi.fn((uid: string) => ({ path: `users/${uid}` })),
}));

vi.mock("firebase/firestore", () => ({
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
  updateDoc: vi.fn(),
}));

vi.mock("./pendingWrites", () => ({
  settle: vi.fn((write: Promise<void>) => write),
  track: vi.fn((write: Promise<void>) => write),
}));

const makeUser = (getIdToken = vi.fn().mockResolvedValue("token-123")): User =>
  ({ uid: "u1", getIdToken }) as unknown as User;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("skipOnboarding", () => {
  const NOW = new Date(2026, 8, 1, 10, 0);
  let txUpdate: ReturnType<typeof vi.fn>;

  const answerAtOnce = () => {
    vi.mocked(runTransaction).mockImplementation(async (_db, run) =>
      run({ update: txUpdate } as unknown as Transaction),
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { onLine: true });
    txUpdate = vi.fn();
    answerAtOnce();
    vi.mocked(updateDoc).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const skip = (user = makeUser(), controller = new AbortController()) =>
    skipOnboarding(user, controller.signal);

  it("asks the server once, then writes the same values on this device", async () => {
    let answered = false;
    vi.mocked(runTransaction).mockImplementation(async (_db, run) => {
      await run({ update: txUpdate } as unknown as Transaction);
      expect(updateDoc).not.toHaveBeenCalled();
      answered = true;
    });

    await skip();

    expect(answered).toBe(true);
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runTransaction).mock.calls[0][2]).toEqual({ maxAttempts: 1 });
    expect(txUpdate).toHaveBeenCalledWith(
      { path: "users/u1" },
      {
        hasCompletedOnboarding: true,
        onboardingCompletedAt: NOW,
        onboardingSkipped: true,
      },
    );
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateDoc).mock.calls[0][1]).toBe(txUpdate.mock.calls[0][1]);
  });

  it("keeps nothing for later when the server can't be reached", async () => {
    vi.mocked(runTransaction).mockRejectedValue({ code: "unavailable" });

    await expect(skip()).rejects.toMatchObject({ code: "unavailable" });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("gives up at the limit, and writes nothing if the answer comes later", async () => {
    const answer = deferred<void>();
    vi.mocked(runTransaction).mockReturnValue(answer.promise);
    let failure: unknown;

    void skip().catch((error) => {
      failure = error;
    });

    await vi.advanceTimersByTimeAsync(OUT_OF_REACH_MS - 1);
    expect(failure).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(failure).toMatchObject({ code: "unavailable" });

    answer.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("skips when the browser wrongly says it is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });

    await expect(skip()).resolves.toBeUndefined();
    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when cancelled while the token is renewed", async () => {
    const token = deferred<string>();
    const controller = new AbortController();
    const skipping = skip(makeUser(vi.fn().mockReturnValue(token.promise)), controller);

    controller.abort();
    token.resolve("token-123");
    await skipping;

    expect(runTransaction).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("sends nothing when the token arrives after the limit", async () => {
    const token = deferred<string>();
    const skipping = skip(makeUser(vi.fn().mockReturnValue(token.promise)));
    const failed = expect(skipping).rejects.toMatchObject({ code: "unavailable" });

    await vi.advanceTimersByTimeAsync(OUT_OF_REACH_MS);
    await failed;
    token.resolve("token-123");
    await vi.advanceTimersByTimeAsync(0);

    expect(runTransaction).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("writes nothing on this device when cancelled while the request is out", async () => {
    const answer = deferred<void>();
    const controller = new AbortController();
    vi.mocked(runTransaction).mockReturnValue(answer.promise);
    const skipping = skip(makeUser(), controller);

    await vi.advanceTimersByTimeAsync(0);
    expect(runTransaction).toHaveBeenCalledTimes(1);
    controller.abort();
    answer.resolve();
    await skipping;

    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("passes on a refusal and writes nothing on this device", async () => {
    vi.mocked(runTransaction).mockRejectedValue({ code: "permission-denied" });

    await expect(skip()).rejects.toMatchObject({ code: "permission-denied" });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("still succeeds when the write on this device fails, and logs it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const refusal = new Error("refused");
    vi.mocked(updateDoc).mockRejectedValue(refusal);

    await expect(skip()).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(0);

    expect(logged).toHaveBeenCalledWith(expect.any(String), refusal);
  });
});
