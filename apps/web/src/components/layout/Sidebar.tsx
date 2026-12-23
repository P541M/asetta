import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SemesterTabsProps } from "@/types/course";
import { getFromLocalStorage, setToLocalStorage } from "../../utils/localStorage";
import SemesterTabs from "../assessment/SemesterTabs";
import { Button } from "../ui/button";
import CourseColorDot from "../ui/CourseColorDot";
import { NAV_ITEMS, type NavigationProps, type SidebarCourses } from "./navigation";
import RailLabel from "./RailLabel";
import UserMenu from "./UserMenu";

interface SidebarProps extends NavigationProps {
  semester: SemesterTabsProps;
  courses: SidebarCourses;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggle: () => void;
}

// Short waits keep a pointer passing over Courses from opening the list, and forgive a slip off the edge
const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 150;

const itemClass = (isActive: boolean) =>
  cn(
    "outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
    // dark: override justified: in dark the card is darker than the tint, so a bg-card item would
    // read as a hole instead of the raised choice (as in ThemePicker)
    isActive
      ? "bg-card font-semibold text-foreground shadow-sm dark:bg-foreground/15"
      : "font-medium text-muted-foreground hover:bg-accent hover:text-foreground",
  );

/**
 * The app's frame from `lg` up: which semester, where in it, and whose it is. Its own surface, in
 * a tint of the student's color, so it stands apart from the page and its panels. Collapsed, it
 * is a rail of icons that name themselves on hover and focus. Its width is `--sidebar-width`,
 * which AppShell sets for everything that has to line up with it. Courses opens to list the
 * semester's courses, each a page of its own.
 */
const Sidebar = ({
  activeTab,
  onSelectTab,
  semester,
  courses,
  onLogout,
  isCollapsed,
  onToggle,
}: SidebarProps) => {
  const ToggleIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;
  const placement = isCollapsed ? "rail" : "sidebar";

  // Closed until the student opens it, and kept in this browser as the sidebar's own state is
  const [coursesOpen, setCoursesOpen] = useState(() =>
    getFromLocalStorage<boolean>("sidebarCoursesOpen", false),
  );
  // Hover opens the list without saving it, so moving away closes it again
  const [hoverOpen, setHoverOpen] = useState(false);
  // Tracks a course page where the student explicitly closed the auto-opened list
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const isHoveredRef = useRef(false);
  const coursesListRef = useRef<HTMLUListElement>(null);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => clearHoverTimer, []);

  const activeCourse = courses.active;
  // Closing the list lasts for that visit to the course's page
  if (dismissedFor !== null && dismissedFor !== activeCourse) setDismissedFor(null);
  // A course's page opens the list while the student is on it, closing again once they leave
  const courseAutoOpen = activeCourse !== null && dismissedFor !== activeCourse;
  const isKeptOpen = coursesOpen || courseAutoOpen;

  const toggleCourses = () => {
    clearHoverTimer();
    setHoverOpen(false);
    if (isKeptOpen) {
      if (coursesOpen) {
        setToLocalStorage("sidebarCoursesOpen", false);
        setCoursesOpen(false);
      }
      setDismissedFor(activeCourse);
    } else {
      setToLocalStorage("sidebarCoursesOpen", true);
      setCoursesOpen(true);
      setDismissedFor(null);
    }
  };
  const hasList = !isCollapsed && courses.list.length > 0;
  if (!hasList && hoverOpen) {
    setHoverOpen(false);
  }
  useEffect(() => {
    if (!hasList) {
      clearHoverTimer();
      isHoveredRef.current = false;
    }
  }, [hasList]);
  const listShown = hasList && (isKeptOpen || hoverOpen);

  const handleCoursesPointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !hasList) return;
    isHoveredRef.current = true;
    clearHoverTimer();
    if (hoverOpen) return;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHoverOpen(true);
    }, HOVER_OPEN_MS);
  };

  const handleCoursesPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    isHoveredRef.current = false;
    clearHoverTimer();
    if (!hoverOpen) return;
    if (coursesListRef.current?.contains(document.activeElement)) return;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHoverOpen(false);
    }, HOVER_CLOSE_MS);
  };

  const handleCoursesListBlur = (e: FocusEvent<HTMLUListElement>) => {
    if (!hoverOpen || isHoveredRef.current) return;
    if (!e.currentTarget.contains(e.relatedTarget)) {
      clearHoverTimer();
      setHoverOpen(false);
    }
  };

  return (
    // z-30: the rail's labels reach over the page
    <aside className="sticky top-0 z-30 hidden h-dvh w-(--sidebar-width) shrink-0 py-4 pl-4 motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-out lg:block">
      <div id="sidebar" className="surface-26 surface-p-4 sidebar-tint flex h-full flex-col gap-5">
        {/* Stacked in the rail, side by side when open; animating height keeps the nav below from jumping */}
        <div
          className={cn(
            "relative motion-safe:transition-[height] motion-safe:duration-200 motion-safe:ease-out",
            isCollapsed ? "h-[5.25rem]" : "h-10",
          )}
        >
          <div
            className={cn(
              "w-full motion-safe:transition-[translate,padding] motion-safe:duration-200 motion-safe:ease-out",
              isCollapsed ? "translate-y-11 pr-0" : "translate-y-0 pr-11",
            )}
          >
            <SemesterTabs {...semester} placement={placement} />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggle}
            aria-expanded={!isCollapsed}
            aria-controls="sidebar"
            className="group absolute top-0 right-0 text-muted-foreground"
          >
            <ToggleIcon className="size-4.5" aria-hidden />
            {isCollapsed ? (
              <RailLabel>Expand sidebar</RailLabel>
            ) : (
              <span className="sr-only">Collapse sidebar</span>
            )}
          </Button>
        </div>

        <nav aria-label="Primary" className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isCourses = id === "courses";
            // With a course's page open, the course is the raised choice and Courses only leads to it
            const isParent = isCourses && listShown && activeCourse !== null;
            const isActive = activeTab === id && !isParent;
            return (
              <div
                key={id}
                onPointerEnter={isCourses ? handleCoursesPointerEnter : undefined}
                onPointerLeave={isCourses ? handleCoursesPointerLeave : undefined}
              >
                <div className="relative">
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onSelectTab(id)}
                    className={cn(
                      // 11px left padding centers the 18px icon in the 40px rail so it stays still while widening
                      "group relative flex h-10 w-full items-center rounded-control pl-[0.6875rem] text-body",
                      itemClass(isActive),
                      isParent && "text-foreground",
                    )}
                  >
                    <Icon
                      className={cn("size-4.5 shrink-0", (isActive || isParent) && "text-primary")}
                      aria-hidden
                    />
                    <span
                      aria-hidden={isCollapsed}
                      className={cn(
                        "min-w-0 flex-1 overflow-hidden whitespace-nowrap text-left motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out",
                        isCollapsed ? "opacity-0" : "opacity-100",
                      )}
                    >
                      <span
                        className={cn(
                          "block truncate pl-3",
                          isCourses && hasList ? "pr-11" : "pr-3",
                        )}
                      >
                        {label}
                      </span>
                    </span>
                    {isCollapsed && <RailLabel>{label}</RailLabel>}
                  </button>
                  {isCourses && hasList && (
                    <button
                      type="button"
                      onClick={toggleCourses}
                      aria-expanded={listShown}
                      aria-controls="sidebar-courses"
                      className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-control text-muted-foreground outline-hidden transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronRight
                        className={cn("size-4 transition-transform", listShown && "rotate-90")}
                        aria-hidden
                      />
                      <span className="sr-only">
                        {isKeptOpen
                          ? "Hide courses"
                          : hoverOpen
                            ? "Keep courses open"
                            : "Show courses"}
                      </span>
                    </button>
                  )}
                </div>

                {isCourses && hasList && (
                  <div
                    inert={!listShown}
                    className={cn(
                      "grid motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 motion-safe:ease-out",
                      listShown
                        ? "grid-rows-[1fr] opacity-100"
                        : "pointer-events-none grid-rows-[0fr] opacity-0",
                    )}
                  >
                    {/* -mx-0.5 px-0.5 and pb-0.5 keep 2px focus rings whole inside overflow-hidden */}
                    <div className="-mx-0.5 min-h-0 overflow-hidden px-0.5">
                      <ul
                        ref={coursesListRef}
                        id="sidebar-courses"
                        aria-label="Courses"
                        onBlur={handleCoursesListBlur}
                        className="flex flex-col gap-0.5 pt-1 pb-0.5"
                      >
                        {courses.list.map((course) => {
                          const isCurrent = activeCourse === course.name;
                          return (
                            <li key={course.name}>
                              <button
                                type="button"
                                aria-current={isCurrent ? "page" : undefined}
                                onClick={() => courses.onSelect(course.name)}
                                // Its dot sits under the label above it
                                className={cn(
                                  "flex h-9 w-full items-center gap-2.5 overflow-hidden rounded-control pr-3 pl-[2.625rem] whitespace-nowrap text-body",
                                  itemClass(isCurrent),
                                )}
                              >
                                <CourseColorDot color={course.color} />
                                <span className="min-w-0 flex-1 truncate text-left">
                                  {course.name}
                                </span>
                                {course.overdue > 0 && (
                                  <span className="text-meta font-semibold tabular-nums text-destructive">
                                    {course.overdue}
                                    <span className="sr-only"> overdue</span>
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="mt-auto">
          <UserMenu
            semesterId={semester.activeSemester?.id}
            onLogout={onLogout}
            placement={placement}
          />
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
