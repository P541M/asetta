import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetLastSemester, getLastSemesterId, rememberSemester } from "./lastSemester";

const stubStorage = () => {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  vi.stubGlobal("window", { localStorage });
  return store;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lastSemester", () => {
  it("returns null when nothing is stored", () => {
    stubStorage();
    expect(getLastSemesterId("u1")).toBeNull();
  });

  it("keeps each account's remembered semester separate", () => {
    stubStorage();
    rememberSemester("u1", "fall");
    rememberSemester("u2", "winter");
    expect(getLastSemesterId("u1")).toBe("fall");
    expect(getLastSemesterId("u2")).toBe("winter");
  });

  it("overwrites the previous semester for the same account", () => {
    stubStorage();
    rememberSemester("u1", "fall");
    rememberSemester("u1", "winter");
    expect(getLastSemesterId("u1")).toBe("winter");
  });

  it("forgets one account without affecting another", () => {
    stubStorage();
    rememberSemester("u1", "fall");
    rememberSemester("u2", "winter");
    forgetLastSemester("u1");
    expect(getLastSemesterId("u1")).toBeNull();
    expect(getLastSemesterId("u2")).toBe("winter");
  });

  it("returns null and does not throw when window is absent", () => {
    expect(getLastSemesterId("u1")).toBeNull();
    expect(() => rememberSemester("u1", "fall")).not.toThrow();
    expect(() => forgetLastSemester("u1")).not.toThrow();
  });

  it("does not throw when localStorage access or writes fail", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked");
      },
    });
    expect(getLastSemesterId("u1")).toBeNull();
    expect(() => rememberSemester("u1", "fall")).not.toThrow();
    expect(() => forgetLastSemester("u1")).not.toThrow();

    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("quota");
        },
        removeItem: () => {
          throw new Error("blocked");
        },
      },
    });
    expect(() => rememberSemester("u1", "fall")).not.toThrow();
    expect(() => forgetLastSemester("u1")).not.toThrow();
  });

  it("returns null when the stored value is not valid JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = stubStorage();
    store.set("lastSemester:u1", "{not json");
    expect(getLastSemesterId("u1")).toBeNull();
  });
});
