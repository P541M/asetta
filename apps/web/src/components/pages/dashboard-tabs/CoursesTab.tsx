import { memo, useEffect } from "react";
import { useAuth } from "../../../contexts/AuthContext";
import { useTab } from "../../../contexts/TabContext";
import { useAssessmentAutoSave } from "../../../hooks/useAssessmentAutoSave";
import { useCourseUpdate } from "../../../hooks/useCourseUpdate";
import { DashboardData } from "../../../types/dashboard";
import { unsavedGradesText } from "../../../utils/unsavedGrades";
import UnsavedGrades from "../../assessment/UnsavedGrades";
import UpdateCourseDialog from "../../course-update/UpdateCourseDialog";
import CoursesOverviewTable from "../../tables/CoursesOverviewTable";
import UndoNotice from "../../ui/UndoNotice";
import CoursePage from "./CoursePage";
import TabError from "./TabError";

/** Every course as a card, or one course's page when the URL names it. */
const CoursesTab = memo(function CoursesTab({ data }: { data: DashboardData }) {
  const { user } = useAuth();
  const { activeTab, activeCourse, openCourse } = useTab();
  const {
    error,
    assessments,
    courses,
    availableCourses,
    selectedSemesterId,
    courseColors,
    setCourseColor,
  } = data;

  // A course renamed or emptied elsewhere has no page: the list shows instead
  const course =
    activeCourse !== null && availableCourses.includes(activeCourse) ? activeCourse : null;

  // Held here, not on the course's page, so an edit that wasn't saved outlives leaving that page
  const { status, refused, queueSave, retry, keepOnly } = useAssessmentAutoSave(
    user,
    selectedSemesterId,
  );

  useEffect(() => {
    // A failed load has no assessments either, and their edits are still unsaved
    if (error) return;
    keepOnly(new Set(assessments.flatMap(({ id }) => id ?? [])));
  }, [assessments, error, keepOnly]);

  // Held here: deleting a course's last assessment closes its page, and its Undo must still show
  const update = useCourseUpdate(
    selectedSemesterId,
    assessments,
    activeTab === "courses" ? activeCourse : null,
  );

  const unsavedNotice = (
    <UnsavedGrades
      message={unsavedGradesText(Object.keys(refused), assessments, course)}
      onRetry={retry}
    />
  );

  const view = () => {
    if (course !== null) {
      return (
        <CoursePage
          data={data}
          courseName={course}
          saveStatus={status}
          unsavedNotice={unsavedNotice}
          queueSave={queueSave}
          refusedEdits={refused}
          onUpdate={() => update.open(course)}
        />
      );
    }
    return error ? (
      <TabError message={error} />
    ) : (
      <CoursesOverviewTable
        courses={courses}
        onSelectCourse={openCourse}
        semesterId={selectedSemesterId}
        courseColors={courseColors}
        setCourseColor={setCourseColor}
        saveStatus={status}
        unsavedNotice={unsavedNotice}
      />
    );
  };

  return (
    <>
      {view()}
      {update.courseName !== null && (
        <UpdateCourseDialog update={update} courseName={update.courseName} />
      )}
      {/* The notice takes the focus, which would pull it behind an open dialog */}
      <UndoNotice
        notice={update.courseName !== null || activeTab !== "courses" ? null : update.notice}
        onUndo={update.undo}
        onDismiss={update.dismiss}
      />
    </>
  );
});

export default CoursesTab;
