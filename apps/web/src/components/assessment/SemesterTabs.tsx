import { useRouter } from "next/router";
import { ChevronDown, GraduationCap, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { SemesterTabsProps } from "@/types/course";
import RailLabel from "../layout/RailLabel";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import SemesterTabsSkeleton from "./semester-tabs/SemesterTabsSkeleton";
import { loadSortableSemesterList } from "./semester-tabs/ManageSemestersModal";

const SemesterTabs = ({
  semesters,
  activeSemester,
  isLoading,
  failed,
  tab,
  onManage,
  placement = "bar",
}: SemesterTabsProps) => {
  const router = useRouter();

  if (isLoading) {
    return <SemesterTabsSkeleton placement={placement} />;
  }

  return (
    <div className="min-w-0">
      {/* One switcher instead of pill clutter: current semester + everything else in the menu */}
      <DropdownMenu
        onOpenChange={(open) => {
          // Fetch Manage semesters' list now, so it is there by the time the item is picked.
          // A failed fetch is retried, and shown, by the list's own load.
          if (open && !failed) loadSortableSemesterList().catch(() => {});
        }}
      >
        <DropdownMenuTrigger asChild>
          {placement === "bar" ? (
            <Button
              type="button"
              variant="secondary"
              className="max-w-full min-w-0 justify-between gap-1.5 px-3"
              aria-label="Switch semester"
            >
              <span className="min-w-0 truncate">{activeSemester?.name ?? "Select semester"}</span>
              <ChevronDown className="shrink-0 text-muted-foreground" aria-hidden />
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              className="group relative w-full justify-start gap-0 px-0"
              aria-label="Switch semester"
            >
              <span
                className={cn(
                  "pointer-events-none absolute inset-0 flex items-center justify-center motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out",
                  placement === "rail" ? "opacity-100" : "opacity-0",
                )}
                aria-hidden
              >
                <GraduationCap className="size-4.5" />
              </span>
              <span
                aria-hidden={placement === "rail"}
                className={cn(
                  "min-w-0 flex-1 overflow-hidden motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out",
                  placement === "rail" ? "opacity-0" : "opacity-100",
                )}
              >
                <span className="flex items-center justify-between gap-1.5 px-3">
                  <span className="min-w-0 truncate">
                    {activeSemester?.name ?? "Select semester"}
                  </span>
                  <ChevronDown className="shrink-0 text-muted-foreground" aria-hidden />
                </span>
              </span>
              {placement === "rail" && (
                <RailLabel>{activeSemester?.name ?? "Select semester"}</RailLabel>
              )}
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side={placement === "rail" ? "right" : "bottom"}>
          {failed ? (
            <DropdownMenuLabel>Couldn&apos;t load your semesters</DropdownMenuLabel>
          ) : (
            <>
              {semesters.length > 0 ? (
                <DropdownMenuRadioGroup
                  value={activeSemester?.id ?? ""}
                  onValueChange={(id) => router.push(`/dashboard/${id}/${tab}`)}
                >
                  {semesters.map((sem) => (
                    <DropdownMenuRadioItem key={sem.id} value={sem.id}>
                      <span className="truncate">{sem.name}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              ) : (
                <DropdownMenuLabel>No semesters yet</DropdownMenuLabel>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onManage}>
                <Settings2 aria-hidden />
                Manage semesters
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

export default SemesterTabs;
