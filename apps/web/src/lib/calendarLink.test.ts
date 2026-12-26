import { describe, expect, it } from "vitest";
import { fakeCalendarFirestore } from "@/test/calendarFirestore";
import {
  calendarLinkPath,
  calendarLinkUrl,
  calendarTokenFromFileName,
  createCalendarToken,
  getCalendarToken,
  newCalendarToken,
  removeCalendarLink,
  replaceCalendarToken,
} from "./calendarLink";

describe("newCalendarToken", () => {
  it("generates unique 43-character base64url tokens", () => {
    const tokens = new Set(Array.from({ length: 20 }, () => newCalendarToken()));
    expect(tokens.size).toBe(20);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });
});

describe("calendarTokenFromFileName", () => {
  const validToken = "a".repeat(43);

  it("extracts a valid 43-character token from `<token>.ics`", () => {
    expect(calendarTokenFromFileName(`${validToken}.ics`)).toBe(validToken);
    const mixed = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
    expect(calendarTokenFromFileName(`${mixed}.ics`)).toBe(mixed);
  });

  it.each([
    ["too short", `${"a".repeat(42)}.ics`],
    ["too long", `${"a".repeat(44)}.ics`],
    ["missing .ics", validToken],
    ["wrong extension", `${validToken}.txt`],
    ["extra suffix", `${validToken}.ics.bak`],
    ["contains slash", `${"a".repeat(20)}/${"a".repeat(22)}.ics`],
    ["contains space", `${"a".repeat(20)} ${"a".repeat(22)}.ics`],
    ["array", [`${validToken}.ics`]],
    ["undefined", undefined],
    ["empty string", ""],
  ])("rejects %s", (_label, input) => {
    expect(calendarTokenFromFileName(input)).toBeNull();
  });
});

describe("calendarLinkUrl", () => {
  it("builds the subscription URL without including any uid", () => {
    const token = newCalendarToken();
    const url = calendarLinkUrl("https://app.asetta.me", token);
    expect(url).toBe(`https://app.asetta.me/api/calendar/${token}.ics`);
    expect(url).not.toContain("user-123");
  });
});

describe("calendar link Firestore operations", () => {
  it("reads only the token field when getting the current token", async () => {
    const token = newCalendarToken();
    const fake = fakeCalendarFirestore({
      [calendarLinkPath("u1")]: {
        token,
        file: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
        builtAt: new Date(Date.UTC(2026, 9, 1)),
      },
    });

    expect(await getCalendarToken(fake.db, "u1")).toBe(token);
    expect(await getCalendarToken(fake.db, "missing")).toBeNull();
  });

  it("creates a token once and returns the existing token on a second call", async () => {
    const fake = fakeCalendarFirestore({ "users/u1": { timeZone: "America/Toronto" } });

    const first = await createCalendarToken(fake.db, "u1");
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const second = await createCalendarToken(fake.db, "u1");
    expect(second).toBe(first);
    expect(fake.store.get(calendarLinkPath("u1"))).toEqual({ token: first });
  });

  it("replaces the token and drops any previously cached file and builtAt", async () => {
    const oldToken = newCalendarToken();
    const fake = fakeCalendarFirestore({
      "users/u1": { timeZone: "America/Toronto" },
      [calendarLinkPath("u1")]: {
        token: oldToken,
        file: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
        builtAt: new Date(Date.UTC(2026, 9, 1)),
      },
    });

    const nextToken = await replaceCalendarToken(fake.db, "u1");
    expect(nextToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nextToken).not.toBe(oldToken);
    expect(fake.store.get(calendarLinkPath("u1"))).toEqual({ token: nextToken });
  });

  it("refuses to create or replace when the user doc is gone", async () => {
    const fake = fakeCalendarFirestore();

    expect(await createCalendarToken(fake.db, "deleted-user")).toBeNull();
    expect(await replaceCalendarToken(fake.db, "deleted-user")).toBeNull();
    expect(fake.store.has(calendarLinkPath("deleted-user"))).toBe(false);
  });

  it("removes the calendar link doc", async () => {
    const fake = fakeCalendarFirestore({
      [calendarLinkPath("u1")]: { token: newCalendarToken() },
    });

    await removeCalendarLink(fake.db, "u1");
    expect(fake.store.has(calendarLinkPath("u1"))).toBe(false);
  });
});
