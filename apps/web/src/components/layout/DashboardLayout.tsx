import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useAuth } from "../../contexts/AuthContext";
import { useRouter } from "next/router";
import { DashboardDataProvider } from "../../contexts/DashboardDataContext";
import { TabProvider, useTab, type TabType } from "../../contexts/TabContext";
import AppShell from "./AppShell";
import SemestersDialog from "../assessment/semester-tabs/SemestersDialog";
import { DashboardData } from "../../types/dashboard";
import LoadErrorScreen from "../ui/LoadErrorScreen";
import LoadingScreen from "../ui/LoadingScreen";
import { useSemesters } from "../../hooks/useSemesters";
import { useSemesterAssessments } from "../../hooks/useSemesterAssessments";
import { useCourseColors } from "../../hooks/useCourseColors";
import { resolveCourseColor } from "../../constants/courseColors";
import { isDashboardLoading } from "../../utils/dashboardLoading";

/**
 * What every signed-in page shares: the account check, the open semester's data and the frame around
 * the page. `_app` keeps it mounted between the dashboard and Settings (`getDashboardLayout`), so
 * the sidebar and the listeners behind it never start over.
 */
const DashboardLayout = ({ children }: { children: ReactNode }) => {
  const { user, loading, userDocError } = useAuth();
  const router = useRouter();
  const { activeTab, setActiveTab, activeCourse, openCourse } = useTab();
  const inDashboard = router.pathname.startsWith("/dashboard");
  // The dashboard has the semester in its path, and Settings in its query (UserMenu), so the
  // sidebar still shows it there and leads back to it
  const urlSemesterId =
    typeof router.query.semester === "string" ? router.query.semester : undefined;

  const {
    semesters,
    setSemesters,
    isLoading: semestersLoading,
    failed: semestersFailed,
    activeSemester,
  } = useSemesters(user, urlSemesterId);
  const [semestersOpen, setSemestersOpen] = useState(false);
  const openSemesters = useCallback(() => setSemestersOpen(true), []);
  const selectedSemester = activeSemester?.name ?? "";
  const selectedSemesterId = activeSemester?.id ?? "";
  const {
    assessments,
    courses,
    availableCourses,
    isLoading: assessmentsLoading,
    error,
    stats,
  } = useSemesterAssessments(user, selectedSemesterId);
  const {
    courseColors,
    courseTargets,
    setCourseColor,
    setCourseTarget,
    loading: preferencesLoading,
  } = useCourseColors(user, selectedSemesterId);
  const isLoading = isDashboardLoading({
    semesters: semestersLoading,
    assessments: assessmentsLoading,
    coursePreferences: preferencesLoading,
  });

  // Only someone who came here signed out goes back to the page: after logging out, the next
  // sign-in opens the dashboard
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (user) wasSignedIn.current = true;
    // Until the router is ready, asPath holds "[semester]" instead of the semester
    if (loading || user || !router.isReady) return;
    router.replace(
      wasSignedIn.current ? "/login" : { pathname: "/login", query: { redirect: router.asPath } },
    );
  }, [user, loading, router]);

  /* Stable identity so the memoized tab components skip re-rendering when an
     unrelated part of the layout (e.g. the active tab) changes */
  const childData = useMemo<DashboardData>(
    () => ({
      selectedSemester,
      selectedSemesterId,
      assessments,
      courses,
      availableCourses,
      error,
      semestersFailed,
      openSemesters,
      stats,
      courseColors,
      setCourseColor,
      courseTargets,
      setCourseTarget,
    }),
    [
      selectedSemester,
      selectedSemesterId,
      assessments,
      courses,
      availableCourses,
      error,
      semestersFailed,
      openSemesters,
      stats,
      courseColors,
      setCourseColor,
      courseTargets,
      setCourseTarget,
    ],
  );

  const courseList = useMemo(
    () =>
      courses.map((course) => ({
        name: course.courseName,
        color: resolveCourseColor(courseColors[course.courseName], course.courseName),
        overdue: course.overdueAssessments,
      })),
    [courses, courseColors],
  );
  // While another semester loads the sidebar keeps the last list: closing and opening again, it
  // would push the places under it up and down. Adjusted during render, as in Sidebar
  const [shownCourses, setShownCourses] = useState(courseList);
  if (!isLoading && shownCourses !== courseList) setShownCourses(courseList);

  if (loading || !user) {
    return <LoadingScreen />;
  }
  if (userDocError) {
    return <LoadErrorScreen error={userDocError} />;
  }

  // From Settings, a place is another page
  const openFromSettings = (tab: TabType, courseName?: string) =>
    router.push({
      pathname: activeSemester ? `/dashboard/${activeSemester.id}/${tab}` : `/dashboard/${tab}`,
      query: courseName === undefined ? {} : { course: encodeURIComponent(courseName) },
    });

  const semesterTab = inDashboard ? activeTab : "assessments";

  return (
    <>
      <AppShell
        activeTab={inDashboard ? activeTab : null}
        onSelectTab={inDashboard ? setActiveTab : (tab) => openFromSettings(tab)}
        courses={{
          list: shownCourses,
          active: activeCourse,
          onSelect: inDashboard ? openCourse : (name) => openFromSettings("courses", name),
        }}
        semester={{
          semesters,
          activeSemester,
          isLoading: semestersLoading,
          failed: semestersFailed,
          tab: semesterTab,
          onManage: openSemesters,
        }}
      >
        <DashboardDataProvider value={isLoading ? null : childData}>
          {children}
        </DashboardDataProvider>
      </AppShell>

      <SemestersDialog
        semesters={semesters}
        setSemesters={setSemesters}
        activeSemester={activeSemester}
        tab={semesterTab}
        isOpen={semestersOpen}
        onClose={() => setSemestersOpen(false)}
      />
    </>
  );
};

/** The `getLayout` of every signed-in page. */
export const getDashboardLayout = (page: ReactElement) => (
  <TabProvider>
    <DashboardLayout>{page}</DashboardLayout>
  </TabProvider>
);
