/** Whether `zone` is an IANA time zone this runtime knows ("America/Toronto", "UTC"). */
export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The browser's IANA zone, saved on the user doc for reminders at 9:30 local; null if unusable. */
export function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(zone) ? zone : null;
  } catch {
    return null;
  }
}

const DAY_MS = 86_400_000;
const clocks = new Map<string, Intl.DateTimeFormat>();

/** How far `zone`'s clock is ahead of UTC at `time`, in milliseconds. */
function offsetAt(time: number, zone: string): number {
  let clock = clocks.get(zone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    clocks.set(zone, clock);
  }
  const part = Object.fromEntries(
    clock.formatToParts(time).map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - time;
}

/**
 * The moment a stored date and time fall on in `zone`, as `new Date(y, m, d, h, min)` gives it on a
 * device there: a time the clock skips moves later, and one it repeats is the first of the two.
 * Not the time zone library's: in a repeated hour its answer depends on the device's own zone.
 */
export function zonedMoment(dateStr: string, timeStr: string, zone: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hours, minutes] = timeStr.split(":").map(Number);
  const wall = Date.UTC(year, month - 1, day, hours, minutes);
  if (Number.isNaN(wall)) return new Date(NaN); // formatToParts throws on an invalid time
  const before = offsetAt(wall - DAY_MS, zone);
  const first = wall - before;
  if (offsetAt(first, zone) === before) return new Date(first);
  const after = offsetAt(wall + DAY_MS, zone);
  const second = wall - after;
  return new Date(offsetAt(second, zone) === after ? second : first);
}

/** A stored zone when it is a real one, else null. */
export const validTimeZone = (value: unknown): string | null =>
  isValidTimeZone(value) ? value : null;

/** Whether two zones' clocks agree all year ("America/Toronto" and "America/New_York"). */
export function sameClock(a: string, b: string, now: Date = new Date()): boolean {
  if (a === b) return true;
  return [0, 6].every((month) => {
    const time = Date.UTC(now.getFullYear(), month, 1);
    return offsetAt(time, a) === offsetAt(time, b);
  });
}

/** What to call a zone: "Toronto", "New York". */
export const zoneCity = (zone: string): string =>
  (zone.split("/").pop() ?? zone).replace(/_/g, " ");

/** The two zones to ask about once a device has moved, or null when there is nothing to ask. */
export function zonesToAsk(
  {
    schoolTimeZone,
    previousTimeZone,
  }: { schoolTimeZone: string | null; previousTimeZone: string | null },
  device: string | null,
  now: Date,
): { before: string; device: string } | null {
  if (schoolTimeZone || !previousTimeZone || !device) return null;
  return sameClock(previousTimeZone, device, now) ? null : { before: previousTimeZone, device };
}

export interface TimeZoneOption {
  zone: string;
  region: string;
  label: string;
}

function zoneOption(zone: string): TimeZoneOption {
  const slash = zone.indexOf("/");
  let label = zoneCity(zone);
  try {
    const name = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longGeneric" })
      .formatToParts()
      .find(({ type }) => type === "timeZoneName")?.value;
    if (name) label = `${label}, ${name}`;
  } catch {
    // The city names it well enough
  }
  return { zone, region: slash < 0 ? "Other" : zone.slice(0, slash).replace(/_/g, " "), label };
}

// Naming every zone is slow enough to notice, so it is done once
let supportedOptions: TimeZoneOption[] | null = null;

/**
 * The zones to pick from, by region. `keep` adds zones this browser's list leaves out: browsers
 * name some differently ("Asia/Calcutta" and "Asia/Kolkata"), so a saved one can be missing.
 */
export function timeZoneOptions(keep: (string | null)[]): TimeZoneOption[] {
  supportedOptions ??= (Intl.supportedValuesOf?.("timeZone") ?? []).map(zoneOption);
  const listed = new Set(supportedOptions.map(({ zone }) => zone));
  const extra = [...new Set(keep)].filter(
    (zone): zone is string => zone !== null && !listed.has(zone),
  );
  return [...supportedOptions, ...extra.map(zoneOption)].sort(
    (a, b) => a.region.localeCompare(b.region) || a.label.localeCompare(b.label),
  );
}
