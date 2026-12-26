import { CircleAlert, CircleDashed, CircleQuestionMark, type LucideIcon } from "lucide-react";
import { Assessment } from "../../../types/assessment";
import { cn } from "@/lib/utils";
import { useNow } from "../../../hooks/useNow";
import { bestOfText } from "../../../utils/bestOf";
import { formatDue } from "../../../utils/dateUtils";
import {
  breakdownStatus,
  countedAssessments,
  earnedPoints,
  type BreakdownStatus,
} from "../../../utils/gradeCalculations";
import { isUnmarked } from "../../../utils/trialMarks";
import { outlineDateText } from "../../../utils/urgency";
import { statusIcons, statusTintClasses } from "../../tables/assessments/StatusSelect";
import NumberField from "../../ui/NumberField";
import StatusChip from "../StatusChip";
import RowValue from "./RowValue";

interface AssessmentBreakdownProps {
  assessments: Assessment[];
  /** The same rows without trial marks, in the same order, for real statuses and mark locks. */
  savedAssessments: Assessment[];
  /** While trying marks, weights and saved marks are plain text and unmarked rows take trials. */
  isTrying: boolean;
  /** A row's weight or mark field was entered. */
  onFieldEnter: (assessmentId: string) => void;
  onWeightChange: (assessmentId: string, value: string) => void;
  onMarkChange: (assessmentId: string, value: string) => void;
  /** A row's mark field was left with this text in it. */
  onMarkCommit: (assessmentId: string, value: string) => void;
}

/* One grid template for the header and the rows (the tableGrid.ts rule). Columns:
   assessment · status · weight · mark · points, left-aligned with one gap, as the assessments
   list has them. */
const gradeGridClass =
  "hidden list-md:grid list-md:grid-cols-[minmax(0,1fr)_9.25rem_6.5rem_6.5rem_3.5rem] list-md:items-center list-md:gap-x-4 list-xl:grid-cols-[minmax(0,2fr)_minmax(9.25rem,1fr)_minmax(6.5rem,1fr)_minmax(6.5rem,1fr)_minmax(3.5rem,0.6fr)]";

/** Icon, tint and label of each row's status; `breakdownStatus` picks it. */
const statusMarkers: Record<
  BreakdownStatus,
  { icon: LucideIcon; tintClass: string; label: string }
> = {
  submitted: {
    icon: statusIcons.Submitted,
    tintClass: statusTintClasses.Submitted,
    label: "Submitted",
  },
  missed: { icon: statusIcons.Missed, tintClass: statusTintClasses.Missed, label: "Missed" },
  review: {
    icon: CircleQuestionMark,
    tintClass: statusTintClasses["In progress"],
    label: "Check date",
  },
  overdue: { icon: CircleAlert, tintClass: statusTintClasses.Missed, label: "Overdue" },
  pending: { icon: CircleDashed, tintClass: statusTintClasses["Not started"], label: "Pending" },
};

const pointsText = (points: number | null) => (points === null ? "-" : points.toFixed(1));

/** Editable weight/mark list for all assessments in the course; the summary above adds them up. */
const AssessmentBreakdown = ({
  assessments,
  savedAssessments,
  isTrying,
  onFieldEnter,
  onWeightChange,
  onMarkChange,
  onMarkCommit,
}: AssessmentBreakdownProps) => {
  const now = useNow();
  const counted = countedAssessments(assessments);

  return (
    <div className="space-y-2">
      <div className={cn(gradeGridClass, "px-4 text-meta text-muted-foreground")}>
        <span>Assessment</span>
        {/* Over the chip's own text, which its padding sets in from the column's edge */}
        <span className="pl-2.5">Status</span>
        <span>Weight</span>
        <span>Mark</span>
        <span>Points</span>
      </div>

      {assessments.map((assessment, index) => {
        const saved = savedAssessments[index] ?? assessment;
        const status = statusMarkers[breakdownStatus(saved, now)];
        const markEditable = !isTrying || isUnmarked(saved);
        const points = earnedPoints(assessment);
        const isDropped = points !== null && !counted.has(assessment);
        const displayedPoints = isDropped ? 0 : points;
        const name = (
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-item text-foreground">{assessment.assignmentName}</h3>
            <p className="text-meta break-words text-muted-foreground">
              {assessment.needsReview
                ? outlineDateText(assessment)
                : `Due ${formatDue(assessment.dueDate, null, now)}`}
              {assessment.isBonus && " · Bonus"}
              {!assessment.isBonus && assessment.bestOf && ` · ${bestOfText(assessment.bestOf)}`}
              {isDropped && " · Not counted"}
            </p>
          </div>
        );

        return (
          <div
            key={assessment.id}
            className="rounded-card card-p-4 bg-secondary/50 transition-colors hover:bg-accent/50 list-md:py-3"
          >
            <div className="space-y-4 list-md:hidden">
              <div className="flex items-start justify-between gap-3">
                {name}
                <StatusChip {...status} className="shrink-0" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                {isTrying ? (
                  <RowValue layout="phone" label="Weight" value={assessment.weight} />
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`weight-${assessment.id}`}
                      className="text-body font-semibold text-foreground"
                    >
                      Weight
                    </label>
                    <div className="flex items-center gap-2">
                      <NumberField
                        id={`weight-${assessment.id}`}
                        value={assessment.weight}
                        onEnter={() => assessment.id && onFieldEnter(assessment.id)}
                        onRawChange={(raw) => assessment.id && onWeightChange(assessment.id, raw)}
                        className="tabular-nums"
                      />
                      <span className="shrink-0 text-muted-foreground">%</span>
                    </div>
                  </div>
                )}
                {markEditable ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`mark-${assessment.id}`}
                      className="text-body font-semibold text-foreground"
                    >
                      {isTrying ? "Trial mark" : "Mark"}
                    </label>
                    <div className="flex items-center gap-2">
                      <NumberField
                        id={`mark-${assessment.id}`}
                        value={assessment.mark ?? null}
                        onEnter={() => assessment.id && onFieldEnter(assessment.id)}
                        onRawChange={(raw) => assessment.id && onMarkChange(assessment.id, raw)}
                        onCommit={(raw) => assessment.id && onMarkCommit(assessment.id, raw)}
                        placeholder="--"
                        className="tabular-nums"
                      />
                      <span className="shrink-0 text-muted-foreground">%</span>
                    </div>
                  </div>
                ) : (
                  <RowValue layout="phone" label="Mark" value={assessment.mark ?? 0} />
                )}
              </div>
              <p className="flex items-center justify-between text-muted-foreground">
                Points toward the grade
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    isDropped ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {pointsText(displayedPoints)}
                </span>
              </p>
            </div>

            {/* Desktop layout: same grid template as the header, one cell per column */}
            <div className={gradeGridClass}>
              {name}
              {/* Hugs its word: a chip has no menu's chevron to fill the column for */}
              <StatusChip {...status} className="justify-self-start" />
              {isTrying ? (
                <RowValue layout="column" label="Weight" value={assessment.weight} />
              ) : (
                <div className="flex items-center gap-2">
                  <NumberField
                    value={assessment.weight}
                    onEnter={() => assessment.id && onFieldEnter(assessment.id)}
                    onRawChange={(raw) => assessment.id && onWeightChange(assessment.id, raw)}
                    aria-label={`Weight of ${assessment.assignmentName}`}
                    className="h-9 w-18 px-2.5 tabular-nums"
                  />
                  <span className="text-muted-foreground">%</span>
                </div>
              )}
              {markEditable ? (
                <div className="flex items-center gap-2">
                  <NumberField
                    value={assessment.mark ?? null}
                    onEnter={() => assessment.id && onFieldEnter(assessment.id)}
                    onRawChange={(raw) => assessment.id && onMarkChange(assessment.id, raw)}
                    onCommit={(raw) => assessment.id && onMarkCommit(assessment.id, raw)}
                    placeholder="--"
                    aria-label={
                      isTrying
                        ? `Trial mark for ${assessment.assignmentName}`
                        : `Mark for ${assessment.assignmentName}`
                    }
                    className="h-9 w-18 px-2.5 tabular-nums"
                  />
                  <span className="text-muted-foreground">%</span>
                </div>
              ) : (
                <RowValue layout="column" label="Mark" value={assessment.mark ?? 0} />
              )}
              <p
                className={cn(
                  "font-semibold tabular-nums",
                  isDropped ? "text-muted-foreground" : "text-foreground",
                )}
              >
                {pointsText(displayedPoints)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default AssessmentBreakdown;
