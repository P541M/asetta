import { describe, expect, it } from "vitest";
import { parseLocalDateTime } from "./dateUtils";
import {
  browserTimeZone,
  isValidTimeZone,
  sameClock,
  timeZoneOptions,
  validTimeZone,
  zoneCity,
  zonedMoment,
  zonesToAsk,
} from "./timeZone";

describe("isValidTimeZone", () => {
  it.each([["America/Toronto"], ["Pacific/Auckland"], ["Asia/Kolkata"], ["UTC"]])(
    "accepts %s",
    (zone) => {
      expect(isValidTimeZone(zone)).toBe(true);
    },
  );

  it.each([[""], ["Etc/Unknown"], ["Mars/Base"], [undefined], [null], [42]])(
    "rejects %j",
    (zone) => {
      expect(isValidTimeZone(zone)).toBe(false);
    },
  );
});

describe("browserTimeZone", () => {
  // Each Vitest project sets TZ, which Intl reports in Node (a browser reports the OS zone). ICU may
  // name it by an alias ("Asia/Calcutta" for Asia/Kolkata); both are valid IANA names.
  it("is the zone this runtime reports", () => {
    const canonical = new Intl.DateTimeFormat("en-US", { timeZone: process.env.TZ });
    expect(browserTimeZone()).toBe(canonical.resolvedOptions().timeZone);
    expect(isValidTimeZone(browserTimeZone())).toBe(true);
  });
});

describe("zonedMoment", () => {
  it.each([
    ["2026-10-15", "23:59", "America/Toronto", Date.UTC(2026, 9, 16, 3, 59)],
    ["2026-03-08", "02:30", "America/Toronto", Date.UTC(2026, 2, 8, 7, 30)],
    ["2026-11-01", "01:30", "America/Toronto", Date.UTC(2026, 10, 1, 5, 30)],
    ["2026-10-25", "01:30", "Europe/London", Date.UTC(2026, 9, 25, 0, 30)],
    ["2026-10-15", "23:59", "Asia/Kolkata", Date.UTC(2026, 9, 15, 18, 29)],
  ])("reads %s %s in %s", (date, time, zone, expected) => {
    expect(zonedMoment(date, time, zone).getTime()).toBe(expected);
  });

  it("gives an invalid date for malformed text", () => {
    expect(Number.isNaN(zonedMoment("soon", "23:59", "America/Toronto").getTime())).toBe(true);
    expect(Number.isNaN(zonedMoment("2026-10-15", "late", "America/Toronto").getTime())).toBe(true);
  });

  it("matches the device's own reading in its zone, through both clock changes", () => {
    const zone = process.env.TZ as string;
    for (const day of ["03-07", "03-08", "03-09", "10-31", "11-01", "11-02"]) {
      for (let hour = 0; hour < 24; hour++) {
        const date = `2026-${day}`;
        const time = `${String(hour).padStart(2, "0")}:30`;
        expect(zonedMoment(date, time, zone)).toEqual(parseLocalDateTime(date, time));
      }
    }
  });
});

describe("validTimeZone", () => {
  it("keeps a real zone and drops anything else", () => {
    expect(validTimeZone("America/Toronto")).toBe("America/Toronto");
    expect(validTimeZone("Mars/Base")).toBeNull();
    expect(validTimeZone(undefined)).toBeNull();
  });
});

describe("sameClock", () => {
  it.each([
    ["America/Toronto", "America/New_York", true],
    ["Asia/Calcutta", "Asia/Kolkata", true],
    ["America/Phoenix", "America/Denver", false],
    ["America/Toronto", "America/Vancouver", false],
  ])("%s and %s: %s", (a, b, same) => {
    expect(sameClock(a, b, new Date(2026, 9, 15))).toBe(same);
  });
});

describe("zoneCity", () => {
  it("is the last part of the name, spaced", () => {
    expect(zoneCity("America/New_York")).toBe("New York");
    expect(zoneCity("UTC")).toBe("UTC");
  });
});

describe("zonesToAsk", () => {
  const now = new Date(2026, 9, 15);
  const moved = { schoolTimeZone: null, previousTimeZone: "America/Toronto" };

  it("is the zone left and the device's, once their clocks differ", () => {
    expect(zonesToAsk(moved, "America/Vancouver", now)).toEqual({
      before: "America/Toronto",
      device: "America/Vancouver",
    });
  });

  it.each([
    ["a school zone is set", { ...moved, schoolTimeZone: "America/Toronto" }, "America/Vancouver"],
    ["the device never moved", { ...moved, previousTimeZone: null }, "America/Vancouver"],
    ["the device has no zone", moved, null],
    ["the clocks agree again", moved, "America/New_York"],
  ])("is null when %s", (_case, stored, device) => {
    expect(zonesToAsk(stored, device, now)).toBeNull();
  });
});

describe("timeZoneOptions", () => {
  it("lists zones by region, with their names", () => {
    const options = timeZoneOptions([]);
    const toronto = options.find(({ zone }) => zone === "America/Toronto");
    expect(toronto?.region).toBe("America");
    expect(toronto?.label).toContain("Toronto, ");
    const regions = options.map(({ region }) => region);
    expect(regions).toEqual([...regions].sort((a, b) => a.localeCompare(b)));
  });

  it("keeps a saved zone the browser's list leaves out, once", () => {
    const options = timeZoneOptions(["UTC", null, "UTC", "America/Toronto"]);
    expect(options.filter(({ zone }) => zone === "UTC")).toHaveLength(1);
    expect(options.filter(({ zone }) => zone === "America/Toronto")).toHaveLength(1);
    expect(options.find(({ zone }) => zone === "UTC")?.region).toBe("Other");
  });
});
