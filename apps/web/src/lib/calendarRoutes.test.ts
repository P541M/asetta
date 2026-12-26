import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCalendarFirestore } from "@/test/calendarFirestore";
import { calendarLinkPath, newCalendarToken, removeCalendarLink } from "./calendarLink";

let currentDb: ReturnType<typeof fakeCalendarFirestore>["db"];
let verifyIdTokenMock = vi.fn();
let getAdminMock = vi.fn();

vi.mock("./firebase-admin", () => ({
  getAdmin: () => getAdminMock(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args: unknown[]) => verifyIdTokenMock(...args) }),
}));

vi.mock("firebase-admin/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase-admin/firestore")>();
  return {
    ...actual,
    getFirestore: () => currentDb,
  };
});

import feedHandler from "../pages/api/calendar/[file]";
import linkHandler from "../pages/api/calendar/link";

function mockReq(overrides: Partial<NextApiRequest> = {}): NextApiRequest {
  return {
    method: "GET",
    headers: {},
    query: {},
    ...overrides,
  } as NextApiRequest;
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    send(payload: unknown) {
      body = payload;
      return res;
    },
    json(payload: unknown) {
      headers["content-type"] = "application/json";
      body = payload;
      return res;
    },
    end() {
      return res;
    },
  };
  return {
    res: res as unknown as NextApiResponse,
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get body() {
      return body;
    },
  };
}

describe("GET/HEAD /api/calendar/[file]", () => {
  beforeEach(() => {
    getAdminMock = vi.fn().mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets no-store, noindex and nosniff headers on 200, 404, 405 and 503", async () => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "UTC" },
      [calendarLinkPath("u1")]: { token },
    });
    currentDb = fake.db;

    const ok = mockRes();
    await feedHandler(mockReq({ method: "GET", query: { file: `${token}.ics` } }), ok.res);
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(ok.headers["cache-control"]).toBe("private, no-store");
    expect(ok.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(ok.headers["x-content-type-options"]).toBe("nosniff");
    expect(String(ok.body)).toContain("BEGIN:VCALENDAR");

    const head = mockRes();
    await feedHandler(mockReq({ method: "HEAD", query: { file: `${token}.ics` } }), head.res);
    expect(head.statusCode).toBe(200);
    expect(head.headers["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(head.body).toBeUndefined();

    const notFound = mockRes();
    await feedHandler(mockReq({ method: "GET", query: { file: "bad" } }), notFound.res);
    expect(notFound.statusCode).toBe(404);
    expect(notFound.headers["cache-control"]).toBe("private, no-store");
    expect(notFound.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(notFound.headers["x-content-type-options"]).toBe("nosniff");

    const methodNotAllowed = mockRes();
    await feedHandler(
      mockReq({ method: "POST", query: { file: `${token}.ics` } }),
      methodNotAllowed.res,
    );
    expect(methodNotAllowed.statusCode).toBe(405);
    expect(methodNotAllowed.headers.allow).toBe("GET, HEAD");
    expect(methodNotAllowed.headers["cache-control"]).toBe("private, no-store");
    expect(methodNotAllowed.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(methodNotAllowed.headers["x-content-type-options"]).toBe("nosniff");

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    getAdminMock.mockRejectedValueOnce(Object.assign(new Error("init failed"), { code: "INIT" }));
    const unavailable = mockRes();
    await feedHandler(mockReq({ method: "GET", query: { file: `${token}.ics` } }), unavailable.res);
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.headers["cache-control"]).toBe("private, no-store");
    expect(unavailable.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(unavailable.headers["x-content-type-options"]).toBe("nosniff");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("answers identically for malformed, unknown and turned-off tokens without reading Firestore on malformed", async () => {
    const turnedOffToken = newCalendarToken();
    const unknownToken = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "UTC" },
      [calendarLinkPath("u1")]: { token: turnedOffToken },
    });
    currentDb = fake.db;

    const malformed = mockRes();
    await feedHandler(mockReq({ query: { file: "not-a-valid-token.ics" } }), malformed.res);
    expect(fake.reads).toEqual({});

    const unknown = mockRes();
    await feedHandler(mockReq({ query: { file: `${unknownToken}.ics` } }), unknown.res);

    const working = mockRes();
    await feedHandler(mockReq({ query: { file: `${turnedOffToken}.ics` } }), working.res);
    expect(working.statusCode).toBe(200);
    await removeCalendarLink(fake.db, "u1");

    const turnedOff = mockRes();
    await feedHandler(mockReq({ query: { file: `${turnedOffToken}.ics` } }), turnedOff.res);

    const snapshot = (r: ReturnType<typeof mockRes>) => ({
      statusCode: r.statusCode,
      headers: r.headers,
      body: r.body,
    });
    expect(snapshot(malformed)).toEqual(snapshot(unknown));
    expect(snapshot(unknown)).toEqual(snapshot(turnedOff));
    expect(malformed.statusCode).toBe(404);
    expect(malformed.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(malformed.body).toBe("Not found");
  });

  it("never logs the token even when Firestore's error message includes it", async () => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore();
    fake.setError(
      Object.assign(new Error(`Query failed for token ${token}`), { code: "UNAVAILABLE" }),
    );
    currentDb = fake.db;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = mockRes();
    await feedHandler(mockReq({ query: { file: `${token}.ics` } }), res.res);
    expect(res.statusCode).toBe(503);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(token);
  });
});

describe("/api/calendar/link", () => {
  beforeEach(() => {
    getAdminMock = vi.fn().mockResolvedValue({});
    verifyIdTokenMock = vi.fn().mockResolvedValue({ uid: "u1" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects missing header with 401, bad token with 401, and signing key failure with 503", async () => {
    currentDb = fakeCalendarFirestore().db;

    const missing = mockRes();
    await linkHandler(mockReq({ method: "GET" }), missing.res);
    expect(missing.statusCode).toBe(401);
    expect(missing.headers["cache-control"]).toBe("private, no-store");

    verifyIdTokenMock.mockRejectedValueOnce(
      Object.assign(new Error("Firebase ID token has expired"), { code: "auth/id-token-expired" }),
    );
    const bad = mockRes();
    await linkHandler(
      mockReq({ method: "GET", headers: { authorization: "Bearer expired" } }),
      bad.res,
    );
    expect(bad.statusCode).toBe(401);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    verifyIdTokenMock.mockRejectedValueOnce(
      Object.assign(new Error("Error fetching public keys"), { code: "auth/argument-error" }),
    );
    const unavailable = mockRes();
    await linkHandler(
      mockReq({ method: "GET", headers: { authorization: "Bearer valid" } }),
      unavailable.res,
    );
    expect(unavailable.statusCode).toBe(503);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("handles GET, POST, PUT, DELETE using the token's uid only, and returns 405 for other methods", async () => {
    const fake = fakeCalendarFirestore({ "users/u1": { timeZone: "UTC" } });
    currentDb = fake.db;
    const authHeaders = { authorization: "Bearer ok" };

    // Unsupported method
    const badMethod = mockRes();
    await linkHandler(mockReq({ method: "PATCH", headers: authHeaders }), badMethod.res);
    expect(badMethod.statusCode).toBe(405);
    expect(badMethod.headers.allow).toBe("GET, POST, PUT, DELETE");
    expect(badMethod.headers["cache-control"]).toBe("private, no-store");

    // GET when off (ignores any uid in query)
    const getOff = mockRes();
    await linkHandler(
      mockReq({ method: "GET", headers: authHeaders, query: { uid: "other" } }),
      getOff.res,
    );
    expect(getOff.statusCode).toBe(200);
    expect(getOff.body).toEqual({ url: null });

    // POST creates link
    const created = mockRes();
    await linkHandler(mockReq({ method: "POST", headers: authHeaders }), created.res);
    expect(created.statusCode).toBe(200);
    const createdUrl = (created.body as { url: string }).url;
    expect(createdUrl).toMatch(/\/api\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(fake.store.has(calendarLinkPath("u1"))).toBe(true);
    expect(fake.store.has(calendarLinkPath("other"))).toBe(false);

    // Second POST returns same link
    const createdAgain = mockRes();
    await linkHandler(mockReq({ method: "POST", headers: authHeaders }), createdAgain.res);
    expect(createdAgain.body).toEqual({ url: createdUrl });

    // GET when on
    const getOn = mockRes();
    await linkHandler(mockReq({ method: "GET", headers: authHeaders }), getOn.res);
    expect(getOn.body).toEqual({ url: createdUrl });

    // PUT replaces link
    const replaced = mockRes();
    await linkHandler(mockReq({ method: "PUT", headers: authHeaders }), replaced.res);
    expect(replaced.statusCode).toBe(200);
    const replacedUrl = (replaced.body as { url: string }).url;
    expect(replacedUrl).toMatch(/\/api\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(replacedUrl).not.toBe(createdUrl);

    // DELETE turns off link
    const removed = mockRes();
    await linkHandler(mockReq({ method: "DELETE", headers: authHeaders }), removed.res);
    expect(removed.statusCode).toBe(200);
    expect(removed.body).toEqual({ url: null });
    expect(fake.store.has(calendarLinkPath("u1"))).toBe(false);
  });

  it("returns 409 on POST/PUT when the user doc does not exist", async () => {
    currentDb = fakeCalendarFirestore().db;
    const authHeaders = { authorization: "Bearer ok" };

    const postRes = mockRes();
    await linkHandler(mockReq({ method: "POST", headers: authHeaders }), postRes.res);
    expect(postRes.statusCode).toBe(409);

    const putRes = mockRes();
    await linkHandler(mockReq({ method: "PUT", headers: authHeaders }), putRes.res);
    expect(putRes.statusCode).toBe(409);
  });

  it("never logs a token when a Firestore error message includes it", async () => {
    const secretToken = newCalendarToken();
    const fake = fakeCalendarFirestore();
    fake.setError(
      Object.assign(new Error(`Failed writing token ${secretToken}`), { code: "ABORTED" }),
    );
    currentDb = fake.db;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = mockRes();
    await linkHandler(mockReq({ method: "GET", headers: { authorization: "Bearer ok" } }), res.res);
    expect(res.statusCode).toBe(500);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(secretToken);
  });
});
