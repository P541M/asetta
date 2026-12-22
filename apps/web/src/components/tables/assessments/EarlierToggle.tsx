import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface EarlierToggleProps {
  count: number;
  isOpen: boolean;
  onToggle: () => void;
}

/** Row above the chronological list that unfolds assessments finished before today. */
const EarlierToggle = ({ count, isOpen, onToggle }: EarlierToggleProps) => (
  <button
    type="button"
    aria-expanded={isOpen}
    onClick={onToggle}
    className="flex w-full items-center justify-between gap-3 rounded-card card-p-4 py-3 text-left text-muted-foreground outline-hidden transition-colors hover:bg-secondary/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
  >
    {isOpen ? "Hide the work finished before today" : `${count} finished before today`}
    <ChevronDown className={cn("size-4 shrink-0", isOpen && "rotate-180")} aria-hidden />
  </button>
);

export default EarlierToggle;
