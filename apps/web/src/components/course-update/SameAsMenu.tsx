import { ChevronDown } from "lucide-react";
import type { Assessment } from "../../types/assessment";
import { NEW } from "../../utils/courseUpdate";
import { dueText } from "../../utils/dueMoment";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";

interface SameAsMenuProps {
  foundId: string;
  /** What the outline or message calls it, to tell one menu's button from the next. */
  foundName: string;
  /** A saved assessment's ID, `NEW`, or "" while the student hasn't said. */
  value: string;
  options: Assessment[];
  disabled: boolean;
  now: Date;
  onPick: (foundId: string, value: string) => void;
}

/** Which of the student's assessments a found one is. */
const SameAsMenu = ({
  foundId,
  foundName,
  value,
  options,
  disabled,
  now,
  onPick,
}: SameAsMenuProps) => {
  // Five quizzes are told apart by their dates
  const optionText = (assessment: Assessment) =>
    `${assessment.assignmentName}, ${
      assessment.needsReview ? "no due date yet" : dueText(assessment, false, now)
    }`;
  const picked = options.find(({ id }) => id === value);
  const shown = picked ? optionText(picked) : value === NEW ? "It's new" : "Choose...";

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="text-meta text-muted-foreground" aria-hidden>
        Same as
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            data-same-as={foundId}
            aria-label={`Same as, for ${foundName}: ${shown}`}
            className="max-w-full min-w-0"
          >
            <span className="truncate">{shown}</span>
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)]">
          <DropdownMenuRadioGroup value={value} onValueChange={(next) => onPick(foundId, next)}>
            <DropdownMenuRadioItem value={NEW}>It&apos;s new</DropdownMenuRadioItem>
            {options.map((assessment) => (
              <DropdownMenuRadioItem
                key={assessment.id}
                value={assessment.id!}
                className="wrap-anywhere"
              >
                {optionText(assessment)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

export default SameAsMenu;
