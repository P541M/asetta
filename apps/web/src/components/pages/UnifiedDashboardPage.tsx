import { useEffect, useMemo } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import dynamic, { type DynamicOptionsLoadingProps } from "next/dynamic";
import { CircleAlert } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useDashboardData } from "../../contexts/DashboardDataContext";
import { useTab, TabType } from "../../contexts/TabContext";
import type { DashboardData } from "../../types/dashboard";
import type { PageWithLayout } from "../../types/page";
import { getLastSemesterId } from "../../utils/lastSemester";
import { missingSemesterFallback } from "../../utils/semesterList";
import { getDashboardLayout } from "../layout/DashboardLayout";
import DashboardPanel, { PanelHold, PanelLoading } from "../layout/DashboardPanel";
import { useTableSettings } from "../tables/assessments/useTableSettings";
import { Button } from "../ui/button";
import ChunkLoading from "../ui/ChunkLoading";
import EmptyState from "../ui/EmptyState";

/* Each tab is its own chunk, so a dashboard page loads only the chrome up front. The open
   tab's chunk is fetched at mount, while auth and the Firestore reads are still loading, so it is
   normally there before the data is. */
const TAB_LOADERS = {
  overview: () => import("./dashboard-tabs/OverviewTab"),
  courses: () => import("./dashboard-tabs/CoursesTab"),
  assessments: () => import("./dashboard-tabs/AssessmentsTab"),
  calendar: () => import("./dashboard-tabs/CalendarTab"),
  add: () => import("./dashboard-tabs/AddTab"),
} satisfies Record<TabType, () => Promise<unknown>>;

const TabLoading = (props: DynamicOptionsLoadingProps) => (
  <PanelHold>
    <ChunkLoading {...props} part="tab" />
  </PanelHold>
);

/** In place of every tab: without the list, each would say the student has nothing yet. */
const SemestersError = () => (
  <div role="alert">
    <EmptyState
      icon={CircleAlert}
      title="Couldn't load your semesters"
      description="Check your connection and try again."
      action={
        <Button type="button" onClick={() => window.location.reload()}>
          Try again
        </Button>
      }
    />
  </div>
);

/** In place of every tab: a link to a deleted semester shouldn't look like an empty one. */
const SemesterNotFound = ({
  semesterName,
  onOpen,
}: {
  semesterName: string;
  onOpen: () => void;
}) => (
  <EmptyState
    title="Semester not found"
    description="It may have been deleted, or the link is wrong."
    action={
      <Button type="button" onClick={onOpen}>
        Open {semesterName}
      </Button>
    }
  />
);

// The tabs render only after the client has the user's data, never on the server. (next/dynamic
// needs its options as a literal in each call.)
const OverviewTab = dynamic(TAB_LOADERS.overview, { ssr: false, loading: TabLoading });
const CoursesTab = dynamic(TAB_LOADERS.courses, { ssr: false, loading: TabLoading });
const AssessmentsTab = dynamic(TAB_LOADERS.assessments, { ssr: false, loading: TabLoading });
const CalendarTab = dynamic(TAB_LOADERS.calendar, { ssr: false, loading: TabLoading });
const AddTab = dynamic(TAB_LOADERS.add, { ssr: false, loading: TabLoading });

const DashboardTabs = ({ data }: { data: DashboardData }) => {
  const { activeTab } = useTab();
  const settings = useTableSettings(data.stats.needsReview);

  return (
    <div>
      <div style={{ display: activeTab === "overview" ? "block" : "none" }}>
        <OverviewTab data={data} onShowDatesToCheck={settings.showDatesToCheck} />
      </div>

      <div style={{ display: activeTab === "courses" ? "block" : "none" }}>
        <CoursesTab data={data} />
      </div>

      <div style={{ display: activeTab === "assessments" ? "block" : "none" }}>
        <AssessmentsTab data={data} settings={settings} />
      </div>

      <div style={{ display: activeTab === "calendar" ? "block" : "none" }}>
        <CalendarTab data={data} />
      </div>

      <div style={{ display: activeTab === "add" ? "block" : "none" }}>
        <AddTab data={data} />
      </div>
    </div>
  );
};

/**
 * Every dashboard route's page. The routes export this one component, so moving between them
 * (switching semester after a tab click) keeps it mounted instead of building the page again.
 */
const UnifiedDashboardPage: PageWithLayout = () => {
  const { user } = useAuth();
  const { activeTab } = useTab();
  const router = useRouter();
  const { semester } = router.query;
  const urlSemesterId = typeof semester === "string" ? semester : undefined;
  const data = useDashboardData();

  useEffect(() => {
    // A failed fetch is retried, and shown, by the tab's own load
    TAB_LOADERS[activeTab]().catch(() => {});
  }, [activeTab]);

  const uid = user?.uid ?? null;
  const fallbackSemester = useMemo(() => {
    if (data === null || data.semestersFailed || !urlSemesterId || data.selectedSemesterId) {
      return null;
    }
    return missingSemesterFallback(
      data.semesters,
      urlSemesterId,
      uid ? getLastSemesterId(uid) : null,
    );
  }, [data, urlSemesterId, uid]);

  return (
    <>
      <Head>
        <title>Dashboard | Asetta</title>
        <meta
          name="description"
          content="See what's due, your courses and grades, and your calendar."
        />
      </Head>

      <DashboardPanel>
        {data === null ? (
          <PanelLoading />
        ) : data.semestersFailed ? (
          <SemestersError />
        ) : fallbackSemester ? (
          <SemesterNotFound
            semesterName={fallbackSemester.name}
            onOpen={() => router.push(`/dashboard/${fallbackSemester.id}/${activeTab}`)}
          />
        ) : (
          /* The tab panels stay mounted (display-toggled) so their state survives switching and a
             tab opens with its data already loaded; memo keeps the hidden ones from re-rendering on
             every interaction. Rendering the hidden ones is what fetches their chunks, once the
             data is in. Another semester starts them over: no search, selection or half-typed edit
             carries across. */
          <DashboardTabs key={data.selectedSemesterId} data={data} />
        )}
      </DashboardPanel>
    </>
  );
};

UnifiedDashboardPage.getLayout = getDashboardLayout;

export default UnifiedDashboardPage;
