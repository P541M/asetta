import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Assessment } from "../../types/assessment";
import { parseLocalDateTime } from "../../utils/dateUtils";
import {
  applyMarkInput,
  changedFields,
  computeBonusWeight,
  computeCurrentGrade,
  computeTotalWeight,
  calculateRequiredGrade,
  earnedPoints,
  GradeEdit,
  hasBonusLeft,
  pendingEdits,
  revertedMark,
  targetToSave,
  weightEdit,
  withEdits,
} from "../../utils/gradeCalculations";
import { parseFractionInput } from "../../utils/numberInput";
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
}

const GradeCalculator: React.FC<GradeCalculatorProps> = ({
  courseName,
  assessments: semesterAssessments,
  savedTarget,
  saveTarget,
  queueSave,
  refusedEdits,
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

  const saveEdit = (assessmentId: string, edit: GradeEdit) => {
    const shown = assessments.find((assessment) => assessment.id === assessmentId);
    if (!shown) return;
    const changed = changedFields(shown, edit);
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
    rowBefore.current = assessments.find((assessment) => assessment.id === assessmentId) ?? null;
  };

  const handleMarkChange = (assessmentId: string, value: string) => {
    const marked = applyMarkInput(assessments, assessmentId, value);
    if (marked === assessments) {
      const shown = assessments.find((assessment) => assessment.id === assessmentId);
      const edit = shown && rowBefore.current ? revertedMark(shown, rowBefore.current) : null;
      if (edit) saveEdit(assessmentId, edit);
      return;
    }
    const edited = marked.find((assessment) => assessment.id === assessmentId);
    if (edited?.id) {
      saveEdit(edited.id, {
        mark: edited.mark ?? null,
        weight: edited.weight,
        status: edited.status,
      });
    }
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

  if (assessments.length === 0) {
    return (
      <EmptyState
        title="No assessments yet"
        description="This course doesn't have any assessments yet."
      />
    );
  }

  // Derived on every render, never kept in state, so an edit can't leave a stale value on screen
  const currentGrade = computeCurrentGrade(assessments);
  const totalWeight = computeTotalWeight(assessments);
  const totalPoints = assessments.reduce((sum, a) => sum + (earnedPoints(a) ?? 0), 0);
  const targetGrade = typedTarget ?? sentTarget ?? savedTarget;
  const requiredGrade = calculateRequiredGrade(assessments, targetGrade, totalWeight);

  return (
    <div className="@container/list space-y-6">
      {targetFailed && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>The target wasn&apos;t saved. Try again.</AlertDescription>
        </Alert>
      )}

      <GradeSummary
        currentGrade={currentGrade}
        targetGrade={targetGrade}
        onTargetInput={setTyped}
        onTargetCommit={commitTarget}
        requiredGrade={requiredGrade}
        totalWeight={totalWeight}
        bonusWeight={computeBonusWeight(assessments)}
        bonusLeft={hasBonusLeft(assessments)}
        totalPoints={totalPoints}
      />

      <AssessmentBreakdown
        assessments={assessments}
        onFieldEnter={handleFieldEnter}
        onWeightChange={handleWeightChange}
        onMarkChange={handleMarkChange}
        onMarkCommit={handleMarkCommit}
      />
    </div>
  );
};

/* Memoized: the course page re-renders on every shallow route change (it reads router.query),
   and this subtree is the heaviest on the dashboard */
export default memo(GradeCalculator);
