import { ChevronRight } from "lucide-react";
import { datesToCheckText } from "../../utils/urgency";

interface DatesToCheckProps {
  count: number;
  onOpen: () => void;
}

/** Overview row showing how many placeholder dates need checking, leading to the filtered list. */
const DatesToCheck = ({ count, onOpen }: DatesToCheckProps) => (
  <button
    type="button"
    onClick={onOpen}
    className="flex w-full items-center justify-between gap-3 rounded-card card-p-4 bg-secondary/50 text-left outline-hidden transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span className="min-w-0">
      <span className="block text-item text-warning">{datesToCheckText(count)}</span>
      <span className="block text-muted-foreground">
        {count === 1
          ? "It gets no reminder until you set its date."
          : "They get no reminders until you set their dates."}
      </span>
    </span>
    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
  </button>
);

export default DatesToCheck;
