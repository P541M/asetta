// The arithmetic behind the grade demo and the final grade calculator. It matches the platform's
// own (apps/web/src/utils/gradeCalculations.ts) for a course with no bonus work or best-of groups:
// a weighted average of what is marked, and the average still needed on what is not.

export interface DemoAssessment {
  name: string;
  due: string;
  weight: number;
  /** Null until it is marked. */
  mark: number | null;
  /** Set on the final exam, so the needed label can tell when only the final is left. */
  kind?: "final";
}

/** The grade so far: marked work only, weighted. Null when nothing weighted is marked. */
export function currentGrade(assessments: DemoAssessment[]): number | null {
  let earned = 0;
  let weight = 0;
  for (const assessment of assessments) {
    if (assessment.mark === null) continue;
    earned += (assessment.mark * assessment.weight) / 100;
    weight += assessment.weight;
  }
  return weight > 0 ? (earned / weight) * 100 : null;
}

/**
 * The average the unmarked work needs for the course to end at `target`, on a course whose
 * weights add up to 100. Null when nothing is left to mark.
 */
export function neededOnRest(assessments: DemoAssessment[], target: number): number | null {
  let earned = 0;
  let remaining = 0;
  for (const assessment of assessments) {
    if (assessment.mark === null) remaining += assessment.weight;
    else earned += (assessment.mark * assessment.weight) / 100;
  }
  return remaining > 0 ? ((target - earned) / remaining) * 100 : null;
}

/**
 * What the figure from `neededOnRest` is for: the final when it is the one assessment still
 * unmarked, and otherwise the average over what is left, as the platform's grade summary says.
 */
export function neededLabel(assessments: DemoAssessment[]): string {
  const unmarked = assessments.filter((assessment) => assessment.mark === null);
  return unmarked.length === 1 && unmarked[0].kind === "final"
    ? "Needed on the final"
    : "Needed on what's left";
}

/**
 * What the final exam needs for the course to end at `target`, given the grade so far on
 * everything else and the final's weight (both percentages). Null when the weight is not
 * between 0 and 100.
 */
export function neededOnFinal(current: number, finalWeight: number, target: number) {
  if (!(finalWeight > 0 && finalWeight <= 100)) return null;
  const share = finalWeight / 100;
  return (target - current * (1 - share)) / share;
}

/** A percentage to one decimal, with no trailing ".0" lost: 72.5, 80.0. */
export const percent = (value: number) => (Math.round(value * 10) / 10).toFixed(1);

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** Digits with one decimal separator at most: "12", "12.", "12,5", ".5". */
const DECIMAL = String.raw`\d+(?:[.,]\d*)?|[.,]\d+`;
const NUMBER = new RegExp(`^([+-]?(?:${DECIMAL}))\\s*%?$`);
const FRACTION = new RegExp(`^(${DECIMAL})\\s*/\\s*(${DECIMAL})$`);

const toNumber = (digits: string) => Number(digits.replace(",", "."));

/**
 * A field's text as a number from 0 to 100, or null unless all of it is one: `parseFloat` would
 * read "17/20" as 17. A comma is a decimal point, since many languages write it so and their phone
 * keypads offer nothing else.
 */
export function parsePercent(raw: string): number | null {
  const match = NUMBER.exec(raw.trim());
  return match ? clamp(toNumber(match[1])) : null;
}

/**
 * A mark typed as a fraction ("17/20"), as a percentage from 0 to 100 with two decimals at most;
 * null for any other text and for a fraction over zero.
 */
export function parseFraction(raw: string): number | null {
  const match = FRACTION.exec(raw.trim());
  if (!match) return null;
  const total = toNumber(match[2]);
  if (total === 0) return null;
  const percentage = clamp((toNumber(match[1]) / total) * 100);
  return Number.isNaN(percentage) ? null : Number(percentage.toFixed(2));
}
