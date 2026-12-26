import { currentGradeView, requiredGradeView } from "./gradeCalculations";

export interface GradeStat {
  value: string;
  label: string;
  note?: string;
  tone?: "muted" | "success" | "destructive";
}

/** What the target still takes, as a figure. */
export function neededStat(
  requiredGrade: number | null,
  hasGrade: boolean,
  bonusLeft: boolean,
): GradeStat {
  const label = "Needed on what's left";
  if (requiredGrade === null) {
    return hasGrade
      ? {
          value: "-",
          label: bonusLeft ? "Only bonus work is left" : "Everything is marked",
          tone: "muted",
        }
      : { value: "-", label, tone: "muted" };
  }
  const required = requiredGradeView(requiredGrade);
  if (required.kind === "secured") {
    return { value: "Nothing", label, note: "Your target is secured", tone: "success" };
  }
  return required.reachable
    ? { value: `${required.text}%`, label }
    : {
        value: `${required.text}%`,
        label,
        note: "More than full marks",
        tone: "destructive",
      };
}

/**
 * The grade and needed figures in words for a screen reader, built from `currentGradeView` and
 * `neededStat` so the announcement can't disagree with what is on screen.
 */
export function figuresText(
  currentGrade: number | null,
  requiredGrade: number | null,
  bonusLeft: boolean,
): string {
  const current = currentGrade !== null ? currentGradeView(currentGrade) : null;
  const gradeSentence = current ? `Current grade ${current.text}%.` : "No grade yet.";
  const needed = neededStat(requiredGrade, current !== null, bonusLeft);
  if (needed.value === "-") {
    return current ? `${gradeSentence} ${needed.label}.` : gradeSentence;
  }
  const note = needed.note ? `, ${needed.note[0].toLowerCase()}${needed.note.slice(1)}` : "";
  return `${gradeSentence} ${needed.label}: ${needed.value}${note}.`;
}
