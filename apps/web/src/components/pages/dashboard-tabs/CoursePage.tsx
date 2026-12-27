import { useState, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { useTab } from "../../../contexts/TabContext";
import type { AutoSaveStatus } from "../../../hooks/assessmentSaveQueue";
import { useNow } from "../../../hooks/useNow";
import { resolveCourseColor } from "../../../constants/courseColors";
import type { DashboardData } from "../../../types/dashboard";
import { getDaysUntil } from "../../../utils/dateUtils";
import { type GradeEdit, resolveTargetGrade, withEdits } from "../../../utils/gradeCalculations";
import { countOf } from "../../../utils/text";
import { isUnmarked } from "../../../utils/trialMarks";
import { daysUntilLabel } from "../../../utils/urgency";
import GradeCalculator from "../../assessment/GradeCalculator";
import { Alert, AlertDescription } from "../../ui/alert";
import { Button } from "../../ui/button";
import CourseColorDot from "../../ui/CourseColorDot";
import PanelHeader from "../../ui/PanelHeader";
import SaveStatus from "../../ui/SaveStatus";

interface CoursePageProps {
  data: DashboardData;
  courseName: string;
  saveStatus: AutoSaveStatus;
  unsavedNotice: ReactNode;
  queueSave: (assessmentId: string, edit: Partial<GradeEdit>) => void;
  refusedEdits: Record<string, Partial<GradeEdit>>;
  /** Opens the update of this course from a new outline or a message. */
  onUpdate: () => void;
}

/**
 * One course: where it stands (its grade, against the target) and each assessment with its weight
 * and mark. The sidebar lists it under Courses, and its card opens it.
 */
const CoursePage = ({
  data,
  courseName,
  saveStatus,
  unsavedNotice,
  queueSave,
  refusedEdits,
  onUpdate,
}: CoursePageProps) => {
  const { setActiveTab } = useTab();
  const now = useNow();
  const {
    selectedSemesterId,
    assessments,
    courses,
    courseColors,
    courseTargets,
    setCourseTarget,
    error,
  } = data;
  const course = courses.find((stats) => stats.courseName === courseName);

  // CoursePage stays mounted when the sidebar opens another course; clear try-marks mode so
  // coming back to this course starts fresh
  const [tryingCourse, setTryingCourse] = useState<string | null>(null);
  if (tryingCourse !== null && tryingCourse !== courseName) {
    setTryingCourse(null);
  }
  const isTrying = tryingCourse === courseName;
  const hasUnmarked = withEdits(assessments, refusedEdits).some(
    (assessment) => assessment.courseName === courseName && isUnmarked(assessment),
  );
  const showTryAction = !error && (isTrying || hasUnmarked);

  const next =
    course?.nextAssignment && course.nextDueDate
      ? `, next: ${course.nextAssignment} (${daysUntilLabel(getDaysUntil(course.nextDueDate, undefined, now)).toLowerCase()})`
      : "";

  // The course's name stays on screen: a collapsed sidebar names only Courses
  const breadcrumb = (
    <span className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        onClick={() => setActiveTab("courses")}
        aria-label="Back to all courses"
        className="shrink-0 rounded-mark text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        Courses
      </button>
      <span aria-hidden className="shrink-0 font-normal text-muted-foreground/60">
        /
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <CourseColorDot color={resolveCourseColor(courseColors[courseName], courseName)} />
        <span className="truncate">{courseName}</span>
      </span>
    </span>
  );

  return (
    <div className="panel-body">
      <PanelHeader
        title={breadcrumb}
        titleVisible
        summary={
          course && (
            // The save status sits on this line, so showing it never moves the page
            <div className="flex flex-wrap items-center gap-x-3">
              <span>
                {course.completedAssessments} of {countOf(course.totalAssessments, "assessment")}{" "}
                done{next}
              </span>
              <SaveStatus status={saveStatus} />
            </div>
          )
        }
        actions={
          error ? undefined : (
            <>
              {!isTrying && (
                <Button type="button" variant="secondary" onClick={onUpdate}>
                  Update from outline
                </Button>
              )}
              {showTryAction && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={(event) => {
                    // Safari leaves focus in an active field when a button is clicked; blur it
                    // first so a typed fraction or target saves before the mode replaces the field
                    event.currentTarget.focus();
                    setTryingCourse(isTrying ? null : courseName);
                  }}
                >
                  {isTrying ? (
                    <>
                      Done
                      <span className="sr-only"> trying marks</span>
                    </>
                  ) : (
                    "Try marks"
                  )}
                </Button>
              )}
            </>
          )
        }
      />

      {unsavedNotice}

      {error ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : (
        <GradeCalculator
          // A new semester starts without the last one's unsaved edits
          key={selectedSemesterId}
          courseName={courseName}
          assessments={assessments}
          savedTarget={resolveTargetGrade(courseTargets[courseName])}
          saveTarget={setCourseTarget}
          queueSave={queueSave}
          refusedEdits={refusedEdits}
          isTrying={isTrying}
        />
      )}
    </div>
  );
};

export default CoursePage;
