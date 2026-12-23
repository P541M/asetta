import { useState } from "react";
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
  const toggleCourses = () => {
    setToLocalStorage("sidebarCoursesOpen", !coursesOpen);
    setCoursesOpen(!coursesOpen);
  };
  // A course's page opens the list, so the sidebar always shows where the student is. Adjusted
  // during render, not in an effect (react.dev, "You Might Not Need an Effect"): the guard stops a
  // loop, and the list is open in the same paint as the page
  const [shownFor, setShownFor] = useState<string | null>(null);
  const activeCourse = courses.active;
  if (activeCourse !== shownFor) {
    setShownFor(activeCourse);
    if (activeCourse !== null && !coursesOpen) setCoursesOpen(true);
  }
  const hasList = !isCollapsed && courses.list.length > 0;
  const listShown = hasList && coursesOpen;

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
              "w-full motion-safe:transition-[transform,padding] motion-safe:duration-200 motion-safe:ease-out",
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
              <div key={id}>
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
                      aria-expanded={coursesOpen}
                      aria-controls="sidebar-courses"
                      className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-control text-muted-foreground outline-hidden transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronRight
                        className={cn("size-4 transition-transform", coursesOpen && "rotate-90")}
                        aria-hidden
                      />
                      <span className="sr-only">
                        {coursesOpen ? "Hide courses" : "Show courses"}
                      </span>
                    </button>
                  )}
                </div>

                {isCourses && listShown && (
                  <ul
                    id="sidebar-courses"
                    aria-label="Courses"
                    className="mt-1 flex flex-col gap-0.5 overflow-hidden"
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
                              "flex h-9 w-full items-center gap-2.5 rounded-control pr-3 pl-[2.625rem] whitespace-nowrap text-body",
                              itemClass(isCurrent),
                            )}
                          >
                            <CourseColorDot color={course.color} />
                            <span className="min-w-0 flex-1 truncate text-left">{course.name}</span>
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
