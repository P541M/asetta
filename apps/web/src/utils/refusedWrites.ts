import type { DocumentData } from "firebase/firestore";
import { courseNameFromPreferencesDocId } from "./courseName";

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function toMillis(value: unknown): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === "object" && value !== null) {
    if ("toMillis" in value && typeof value.toMillis === "function") {
      const ms = (value as { toMillis: () => unknown }).toMillis();
      return typeof ms === "number" && !Number.isNaN(ms) ? ms : null;
    }
    if ("toDate" in value && typeof value.toDate === "function") {
      const date = (value as { toDate: () => unknown }).toDate();
      if (date instanceof Date) {
        const ms = date.getTime();
        return Number.isNaN(ms) ? null : ms;
      }
    }
  }
  return null;
}

function isTimeValue(value: unknown): boolean {
  return toMillis(value) !== null;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (
    typeof a === "object" &&
    a !== null &&
    typeof b === "object" &&
    b !== null &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
    for (const key of keys) {
      if (!deepEqual(aObj[key], bObj[key])) return false;
    }
    return true;
  }
  return false;
}

/** What a change is called in a notice: an assessment's name, a semester's, a course's, or "Settings". */
export function changeLabel(path: string, data: DocumentData | undefined): string | null {
  const segments = path.replace(/^\/+/, "").split("/");
  if (segments[0] !== "users") return null;
  if (segments.length === 2) return "Settings";
  if (segments.length === 4 && segments[2] === "semesters") {
    return nonEmptyString(data?.name);
  }
  if (segments.length === 6 && segments[2] === "semesters") {
    if (segments[4] === "assessments") return nonEmptyString(data?.assignmentName);
    if (segments[4] === "coursePreferences") {
      return nonEmptyString(courseNameFromPreferencesDocId(segments[5]));
    }
  }
  return null;
}

/** Whether the server holds something else than what this device had waiting. */
export function wasRefused(expected: DocumentData, saved: DocumentData | undefined): boolean {
  if (saved === undefined) return true;

  const keys = new Set([...Object.keys(expected), ...Object.keys(saved)]);
  let differs = false;
  for (const key of keys) {
    const expectedValue = expected[key];
    const savedValue = saved[key];
    if (
      (expectedValue === undefined || isTimeValue(expectedValue)) &&
      (savedValue === undefined || isTimeValue(savedValue))
    ) {
      continue;
    }
    if (!deepEqual(expectedValue, savedValue)) {
      differs = true;
      break;
    }
  }
  if (!differs) return false;

  const expectedUpdated = toMillis(expected.updatedAt);
  const savedUpdated = toMillis(saved.updatedAt);
  if (expectedUpdated !== null && savedUpdated !== null && savedUpdated >= expectedUpdated) {
    return false;
  }
  return true;
}

/** Notice text for refused changes, or null when there are none. The same name twice counts once. */
export function refusedText(labels: readonly (string | null)[]): string | null {
  const seen = new Set<string>();
  const unique: (string | null)[] = [];
  for (const label of labels) {
    if (label === null) {
      unique.push(null);
    } else if (!seen.has(label)) {
      seen.add(label);
      unique.push(label);
    }
  }

  if (unique.length === 0) return null;
  if (unique.length === 1) {
    return unique[0] !== null
      ? `Your change to ${unique[0]} wasn't saved. Check it and try again.`
      : "One of your changes wasn't saved. Check your latest changes.";
  }
  return `${unique.length} of your changes weren't saved. Check your latest changes.`;
}
