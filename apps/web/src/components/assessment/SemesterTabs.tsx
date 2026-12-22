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
          {placement === "rail" ? (
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="group relative"
              aria-label="Switch semester"
            >
              <GraduationCap className="size-4.5" aria-hidden />
              <RailLabel>{activeSemester?.name ?? "Select semester"}</RailLabel>
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              className={cn(
                "max-w-full min-w-0 justify-between gap-1.5 px-3",
                placement === "sidebar" && "w-full",
              )}
              aria-label="Switch semester"
            >
              <span className="min-w-0 truncate">{activeSemester?.name ?? "Select semester"}</span>
              <ChevronDown className="shrink-0 text-muted-foreground" aria-hidden />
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
