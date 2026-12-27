import { useId, type ReactNode } from "react";
import { Checkbox } from "../ui/checkbox";

export interface Change {
  key: string;
  isTicked: boolean;
  label: ReactNode;
  /** What backs the change up, read after the label and left out of the tap target's name. */
  detail?: ReactNode;
}

interface ChangeTickProps extends Omit<Change, "key"> {
  disabled: boolean;
  onChange: (ticked: boolean) => void;
}

const ChangeTick = ({ isTicked, label, detail, disabled, onChange }: ChangeTickProps) => {
  const detailId = useId();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-foreground">
        <Checkbox
          checked={isTicked}
          disabled={disabled}
          onCheckedChange={(value) => onChange(value === true)}
          aria-describedby={detail ? detailId : undefined}
        />
        <span className="min-w-0">{label}</span>
      </label>
      {detail && (
        <div id={detailId} className="pl-8 text-meta text-muted-foreground wrap-anywhere">
          {detail}
        </div>
      )}
    </div>
  );
};

interface UpdateCardProps {
  name: string;
  changes: Change[];
  disabled: boolean;
  onTick: (key: string, ticked: boolean) => void;
  /** Lines about the assessment that there is nothing to tick for. */
  children?: ReactNode;
}

/** One assessment in an update's review, with a tick for each change to it. */
const UpdateCard = ({ name, changes, disabled, onTick, children }: UpdateCardProps) => {
  const nameId = useId();
  return (
    <div role="group" aria-labelledby={nameId} className="rounded-card card-p-4 bg-secondary/50">
      <p id={nameId} className="font-medium text-foreground wrap-anywhere">
        {name}
      </p>
      <div className="mt-1 space-y-2">
        {changes.map(({ key, ...change }) => (
          <ChangeTick
            key={key}
            {...change}
            disabled={disabled}
            onChange={(ticked) => onTick(key, ticked)}
          />
        ))}
        {children}
      </div>
    </div>
  );
};

export default UpdateCard;
