/** Which of the open semester's reads are still waiting for their first answer. */
interface DashboardReads {
  semesters: boolean;
  assessments: boolean;
  coursePreferences: boolean;
}

/**
 * Whether the dashboard still waits for its data. The semesters count: until they are in there is
 * no semester to read, so the other two aren't loading either, and a student with a full semester
 * would see the empty page. The courses' colors and targets count too, or a page would show a
 * default and then the student's own.
 */
export function isDashboardLoading(loading: DashboardReads): boolean {
  return loading.semesters || loading.assessments || loading.coursePreferences;
}
