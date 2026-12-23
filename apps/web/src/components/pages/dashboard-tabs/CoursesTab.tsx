import { memo, useEffect } from "react";
import { useAuth } from "../../../contexts/AuthContext";
import { useTab } from "../../../contexts/TabContext";
import { useAssessmentAutoSave } from "../../../hooks/useAssessmentAutoSave";
import { DashboardData } from "../../../types/dashboard";
import type { GradeEdit } from "../../../utils/gradeCalculations";
import { unsavedGradesText } from "../../../utils/unsavedGrades";
import UnsavedGrades from "../../assessment/UnsavedGrades";
import CoursesOverviewTable from "../../tables/CoursesOverviewTable";
import CoursePage from "./CoursePage";
import TabError from "./TabError";

/** Every course as a card, or one course's page when the URL names it. */
const CoursesTab = memo(function CoursesTab({ data }: { data: DashboardData }) {
  const { user } = useAuth();
  const { activeCourse, openCourse } = useTab();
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
  const { status, refused, queueSave, retry, keepOnly } = useAssessmentAutoSave<Partial<GradeEdit>>(
    user,
    selectedSemesterId,
  );

  useEffect(() => {
    // A failed load has no assessments either, and their edits are still unsaved
    if (error) return;
    keepOnly(new Set(assessments.flatMap(({ id }) => id ?? [])));
  }, [assessments, error, keepOnly]);

  const unsavedNotice = (
    <UnsavedGrades
      message={unsavedGradesText(Object.keys(refused), assessments, course)}
      onRetry={retry}
    />
  );

  if (course !== null) {
    return (
      <CoursePage
        data={data}
        courseName={course}
        saveStatus={status}
        unsavedNotice={unsavedNotice}
        queueSave={queueSave}
        refusedEdits={refused}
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
});

export default CoursesTab;
