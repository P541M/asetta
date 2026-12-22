import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { NEEDS_REVIEW_FILTER } from "../../../utils/semesterAssessments";
import { Button } from "../../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui/dropdown-menu";

// Done holds Missed too, so it isn't called Submitted. The keys are older than the labels
// and stay, so a filter stored by useTableSettings carries over.
const FILTERS = [
  { value: "all", label: "All assessments" },
  { value: "not_submitted", label: "To do" },
  { value: "overdue", label: "Overdue" },
  { value: "due_week", label: "Due this week" },
  { value: NEEDS_REVIEW_FILTER, label: "Dates to check" },
  { value: "submitted", label: "Done" },
];

const SORTS = [
  { value: "due", label: "Due date" },
  { value: "course", label: "Course" },
  { value: "weight", label: "Weight" },
];

interface ViewMenuProps {
  filter: string;
  onFilterChange: (filter: string) => void;
  hasDatesToCheck: boolean;
  /** Left out where the view has its own order, as the calendar does. */
  sorting?: {
    sort: string;
    onSortChange: (sort: string) => void;
    /** The sorts this list can't use, because its rows don't show what they sort by. */
    hidden: string[];
  };
  className?: string;
}

/** Which assessments a tab shows, and in what order: one menu, the same on every tab. */
const ViewMenu = ({
  filter,
  onFilterChange,
  hasDatesToCheck,
  sorting,
  className,
}: ViewMenuProps) => {
  const filters = FILTERS.filter(({ value }) => value !== NEEDS_REVIEW_FILTER || hasDatesToCheck);
  // A stored choice the list doesn't offer reads as the first one, which is what it shows
  const shown = filters.find(({ value }) => value === filter) ?? filters[0];
  const sorts = SORTS.filter(({ value }) => !sorting?.hidden.includes(value));
  const order = sorts.find(({ value }) => value === sorting?.sort) ?? sorts[0];
  const label =
    order === SORTS[0] ? shown.label : `${shown.label}, by ${order.label.toLowerCase()}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          className={cn("w-full justify-between sm:w-auto sm:min-w-40", className)}
          aria-label={`${sorting ? "Filter and sort" : "Filter"}: ${label}`}
        >
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDown className="text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Show</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={shown.value} onValueChange={onFilterChange}>
          {filters.map(({ value, label: name }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {sorting && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={order.value} onValueChange={sorting.onSortChange}>
              {sorts.map(({ value, label: name }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ViewMenu;
