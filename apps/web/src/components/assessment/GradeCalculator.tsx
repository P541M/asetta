import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTrialAnnouncement } from "../../hooks/useTrialAnnouncement";
import { Assessment } from "../../types/assessment";
import { parseLocalDateTime } from "../../utils/dateUtils";
import {
  changedFields,
  computeBonusWeight,
  computeCurrentGrade,
  computePoints,
  computeTotalWeight,
  calculateRequiredGrade,
  GradeEdit,
  hasBonusLeft,
  pendingEdits,
  targetToSave,
  weightEdit,
  withEdits,
} from "../../utils/gradeCalculations";
import { figuresText } from "../../utils/gradeFigures";
import { parseFractionInput } from "../../utils/numberInput";
import {
  markInput,
  NO_TRIALS,
  openTrials,
  type TrialMarks,
  withTrialMarks,
} from "../../utils/trialMarks";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "../ui/alert";
import EmptyState from "../ui/EmptyState";
import GradeSummary from "./grade-calculator/GradeSummary";
import AssessmentBreakdown from "./grade-calculator/AssessmentBreakdown";

interface GradeCalculatorProps {
  courseName: string;
  /** The semester's assessments, live from the dashboard's listener. */
  assessments: Assessment[];
  /** The course's target, live from its preferences (`resolveTargetGrade`). */
  savedTarget: number;
  saveTarget: (courseName: string, target: number) => Promise<void>;
  queueSave: (assessmentId: string, edit: Partial<GradeEdit>) => void;
  refusedEdits: Record<string, Partial<GradeEdit>>;
  /** Whether the student is trying marks on unmarked assessments without saving them. */
  isTrying: boolean;
}

const GradeCalculator: React.FC<GradeCalculatorProps> = ({
  courseName,
  assessments: semesterAssessments,
  savedTarget,
  saveTarget,
  queueSave,
  refusedEdits,
  isTrying,
}) => {
  // Typed edits the live data doesn't show yet (saves are debounced), by assessment ID
  const [edits, setEdits] = useState<Record<string, Partial<GradeEdit>>>({});

  // Saved edits drop out once the live data shows them
  const [checkedAgainst, setCheckedAgainst] = useState(semesterAssessments);
  if (checkedAgainst !== semesterAssessments) {
    setCheckedAgainst(semesterAssessments);
    setEdits(pendingEdits(edits, semesterAssessments));
  }

  const courseAssessments = useMemo(
    () =>
      semesterAssessments
        .filter((assessment) => assessment.courseName === courseName)
        .sort(
          (a, b) =>
            parseLocalDateTime(a.dueDate, a.dueTime).getTime() -
            parseLocalDateTime(b.dueDate, b.dueTime).getTime(),
        ),
    [semesterAssessments, courseName],
  );
  // Firestore shows a write at once and takes it back when it is refused, so the live data has
  // dropped a refused edit from `edits` by then; `refusedEdits` holds its newest values
  const assessments = useMemo(
    () => withEdits(withEdits(courseAssessments, edits), refusedEdits),
    [courseAssessments, edits, refusedEdits],
  );

  const [trials, setTrials] = useState<TrialMarks>(NO_TRIALS);
  // Judged with the unsaved edits laid over, so a mark still saving counts as a mark. A trial that
  // meets a real mark leaves the state for good, or clearing that mark would bring it back.
  const liveTrials = isTrying ? openTrials(trials, assessments) : NO_TRIALS;
  if (liveTrials !== trials) setTrials(liveTrials);
  const shown = useMemo(() => withTrialMarks(assessments, liveTrials), [assessments, liveTrials]);

  const saveEdit = (assessmentId: string, edit: GradeEdit) => {
    const row = assessments.find((assessment) => assessment.id === assessmentId);
    if (!row) return;
    const changed = changedFields(row, edit);
    // An edit back to what the live data shows isn't kept: no save of it would bring news to drop it
    setEdits((current) =>
      pendingEdits(
        { ...current, [assessmentId]: { ...current[assessmentId], ...changed } },
        semesterAssessments,
      ),
    );
    queueSave(assessmentId, changed);
  };

  // The row as it was when its mark or weight field was entered, for text that turns out not to be
  // a number: the live data can't say, since a pause while typing saves what is there so far
  const rowBefore = useRef<Assessment | null>(null);
  const handleFieldEnter = (assessmentId: string) => {
    rowBefore.current = shown.find((assessment) => assessment.id === assessmentId) ?? null;
  };

  const handleMarkChange = (assessmentId: string, value: string) => {
    const input = markInput(
      shown,
      assessmentId,
      value,
      rowBefore.current,
      isTrying ? liveTrials : null,
    );
    if (!input) return;
    if ("save" in input) saveEdit(assessmentId, input.save);
    else setTrials(input.trials);
  };

  const handleMarkCommit = (assessmentId: string, value: string) => {
    const mark = parseFractionInput(value);
    if (mark !== null) handleMarkChange(assessmentId, String(mark));
  };

  const handleWeightChange = (assessmentId: string, value: string) => {
    const edited = assessments.find((assessment) => assessment.id === assessmentId);
    const edit =
      edited && rowBefore.current ? weightEdit(edited, value, rowBefore.current.weight) : null;
    if (edited?.id && edit) saveEdit(edited.id, edit);
  };

  // The target as typed: shown and projected at once, saved only when the field is left.
  // The ref lets the cleanup below read the draft without re-running on each keystroke.
  const [typedTarget, setTypedTarget] = useState<number | null>(null);
  const typedTargetRef = useRef<number | null>(null);
  const setTyped = (target: number | null) => {
    typedTargetRef.current = target;
    setTypedTarget(target);
  };
  // A target just saved, shown until the live data has it: the listener answers a write a moment
  // after the field lets go of it, and the old target would show in between
  const [sentTarget, setSentTarget] = useState<number | null>(null);
  const [targetFailed, setTargetFailed] = useState(false);

  if (sentTarget === savedTarget) setSentTarget(null);

  const commitTarget = () => {
    const target = targetToSave(typedTargetRef.current, savedTarget);
    setTyped(null);
    if (target === null) return;
    setTargetFailed(false);
    setSentTarget(target);
    saveTarget(courseName, target).catch((error) => {
      console.error("Failed to update target grade:", error);
      setSentTarget(null);
      setTargetFailed(true);
    });
  };

  // A draft still open when the course changes or the tab unmounts saves to its own course:
  // a removed field gets no blur
  useEffect(() => {
    const draft = typedTargetRef;
    return () => {
      const pending = draft.current;
      draft.current = null;
      setTypedTarget(null);
      setSentTarget(null);
      if (pending !== null) {
        saveTarget(courseName, pending).catch((error) => {
          console.error("Failed to update target grade:", error);
        });
      }
    };
  }, [courseName, saveTarget]);

  // Derived on every render, never kept in state, so an edit can't leave a stale value on screen
  const currentGrade = computeCurrentGrade(shown);
  const totalWeight = computeTotalWeight(shown);
  const bonusWeight = computeBonusWeight(shown);
  const bonusLeft = hasBonusLeft(shown);
  const totalPoints = computePoints(shown);
  const targetGrade = typedTarget ?? sentTarget ?? savedTarget;
  const requiredGrade = calculateRequiredGrade(shown, targetGrade, totalWeight);
  const announcement = useTrialAnnouncement(
    isTrying,
    figuresText(currentGrade, requiredGrade, bonusLeft),
  );

  if (assessments.length === 0) {
    return (
      <EmptyState
        title="No assessments yet"
        description="Add this course's assessments to see its grade."
      />
    );
  }

  return (
    <div className="@container/list space-y-6">
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {targetFailed && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>The target wasn&apos;t saved. Try again.</AlertDescription>
        </Alert>
      )}

      {isTrying && (
        <div className="rounded-card card-p-4 bg-secondary/50">
          <p className="font-semibold text-foreground">Trying marks</p>
          <p className="text-muted-foreground">
            These figures include your trial marks. Nothing you try is saved.
          </p>
        </div>
      )}

      <GradeSummary
        currentGrade={currentGrade}
        targetGrade={targetGrade}
        onTargetInput={setTyped}
        onTargetCommit={commitTarget}
        requiredGrade={requiredGrade}
        totalWeight={totalWeight}
        bonusWeight={bonusWeight}
        bonusLeft={bonusLeft}
        totalPoints={totalPoints}
        isTrying={isTrying}
      />

      <AssessmentBreakdown
        // Remount on mode change so no field carries typed text from one mode into the other
        key={isTrying ? "trial" : "saved"}
        assessments={shown}
        savedAssessments={assessments}
        isTrying={isTrying}
        onFieldEnter={handleFieldEnter}
        onWeightChange={handleWeightChange}
        onMarkChange={handleMarkChange}
        onMarkCommit={handleMarkCommit}
      />
    </div>
  );
};

/* Memoized: the course page re-renders on every clock tick (`useNow`) and whenever `TabContext`
   changes, and this subtree is the heaviest on the dashboard */
export default memo(GradeCalculator);
