import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useRouter } from "next/router";
import type { ParsedUrlQuery } from "querystring";

export type TabType = "overview" | "assessments" | "courses" | "calendar" | "add";

const TABS: TabType[] = ["overview", "assessments", "courses", "calendar", "add"];

interface TabContextType {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  /** The course whose page is open inside Courses, or null on the list of courses. */
  activeCourse: string | null;
  openCourse: (courseName: string) => void;
}

const TabContext = createContext<TabContextType | undefined>(undefined);

/**
 * The tab a dashboard URL opens: `?tab=` first, then the path. A course's grades and a course's
 * assessments used to be views of their own; their links now open the course's page in Courses.
 */
export function tabFromUrl(query: ParsedUrlQuery, pathname: string): TabType {
  const named = typeof query.tab === "string" ? query.tab : pathname.split("/").at(-1);
  if (named === "grades") return "courses";
  if (named === "assessments" && typeof query.course === "string") return "courses";
  return TABS.find((tab) => tab === named) ?? "overview";
}

/** The course in `?course=`, which is stored encoded so a name with a slash survives the URL. */
function courseFromQuery(query: ParsedUrlQuery): string | null {
  if (typeof query.course !== "string") return null;
  try {
    return decodeURIComponent(query.course);
  } catch {
    return query.course;
  }
}

/** Where the dashboard is: the open tab, and the course whose page is open inside Courses. */
export interface Place {
  tab: TabType;
  course: string | null;
}

export function placeFromUrl(query: ParsedUrlQuery, pathname: string): Place {
  const tab = tabFromUrl(query, pathname);
  return { tab, course: tab === "courses" ? courseFromQuery(query) : null };
}

export const isSamePlace = (a: Place, b: Place): boolean =>
  a.tab === b.tab && a.course === b.course;

/** The query that opens a place, keeping whatever else the address holds. */
export function queryForPlace(query: ParsedUrlQuery, { tab, course }: Place): ParsedUrlQuery {
  const next: ParsedUrlQuery = { ...query, tab };
  // Any move leaves a course's page, unless it opens one
  delete next.course;
  if (course !== null) next.course = encodeURIComponent(course);
  return next;
}

export const TabProvider = ({ children }: { children: React.ReactNode }) => {
  const router = useRouter();
  const [place, setPlace] = useState<Place>(() => placeFromUrl(router.query, router.pathname));

  // A new address sets the place during render, not in an effect: this outlives the pages, so a page
  // that opened on another tab would paint the last one first
  const [placedFor, setPlacedFor] = useState(router.asPath);
  if (router.asPath !== placedFor) {
    setPlacedFor(router.asPath);
    setPlace(placeFromUrl(router.query, router.pathname));
  }

  // The tab and the course change together, before the shallow route lands: read from the URL
  // alone, a course opened from another tab would show the list of courses until it did
  const go = useCallback(
    (next: Place) => {
      // Compared with the place, not the address: one place has several addresses
      // (/overview, ?tab=overview), and the address is behind until the route lands
      if (isSamePlace(next, place)) return;
      setPlace(next);
      router.push(
        { pathname: router.asPath.split("?")[0], query: queryForPlace(router.query, next) },
        undefined,
        { shallow: true },
      );
    },
    [router, place],
  );

  const setActiveTab = useCallback((tab: TabType) => go({ tab, course: null }), [go]);
  const openCourse = useCallback((course: string) => go({ tab: "courses", course }), [go]);
  const { tab: activeTab, course: activeCourse } = place;

  // Memoized so context consumers only re-render when what they read changes
  const value = useMemo(
    () => ({ activeTab, setActiveTab, activeCourse, openCourse }),
    [activeTab, setActiveTab, activeCourse, openCourse],
  );

  return <TabContext.Provider value={value}>{children}</TabContext.Provider>;
};

export const useTab = (): TabContextType => {
  const context = useContext(TabContext);
  if (context === undefined) {
    throw new Error("useTab must be used within a TabProvider");
  }
  return context;
};
