// Term words that, in capitals and before a year ("FALL 2026"), look like a course code.
const TERM_WORDS = new Set(["FALL", "WINTER", "SPRING", "SUMMER", "AUTUMN"]);

/**
 * The first course code in the text ("CIS 3760", "CIS*3760", "MATH1010A"), as "CIS3760". Codes are
 * capitals at a word boundary, so "Winter 2027" never reads as "nter2027".
 */
export function courseCode(text: string): string | null {
  for (const match of text.matchAll(/\b([A-Z]{2,4})[\s*-]?(\d{3,4}[A-Z]*)\b/g)) {
    if (TERM_WORDS.has(match[1]) && /^\d{4}$/.test(match[2])) continue;
    return `${match[1]}${match[2]}`;
  }
  return null;
}

/** Whether two course names carry codes of two different courses. False when either has none. */
export function isOtherCourse(saved: string, found: string): boolean {
  const names = [saved.toUpperCase(), found.toUpperCase()];
  const [a, b] = names.map((name) => courseCode(name)?.match(/^([A-Z]+)(\d+[A-Z]*)$/));
  if (!a || !b || a[0] === b[0]) return false;
  // "MATH/STAT 2050" and "MATH 2050" are one course
  const holds = (name: string, letters: string) => new RegExp(`\\b${letters}\\b`).test(name);
  return !(a[2] === b[2] && (holds(names[0], b[1]) || holds(names[1], a[1])));
}

/** The first course code in the text, or without one the text after "Course:" or "Course title:". */
export function extractCourseName(text: string): string | null {
  const code = courseCode(text);
  if (code) return code;
  const courseTitlePattern = /[Cc]ourse\s*(?:[Tt]itle)?:?\s*([A-Za-z0-9\s&]+)/;
  const titleMatch = text.match(courseTitlePattern);
  if (titleMatch) return titleMatch[1].trim();
  return null;
}
