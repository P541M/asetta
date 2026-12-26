import { formatPercent } from "../../../utils/gradeCalculations";

interface RowValueProps {
  layout: "phone" | "column";
  label: "Weight" | "Mark";
  value: number;
}

/**
 * Plain-text weight or mark shown in place of a field while trying marks, matching the field's
 * height so rows don't shift when the mode toggles.
 */
const RowValue = ({ layout, label, value }: RowValueProps) => {
  if (layout === "phone") {
    return (
      <div className="space-y-1.5">
        <p className="text-body font-semibold text-foreground">{label}</p>
        <p className="flex h-11 items-center tabular-nums text-foreground">
          {formatPercent(value)}
        </p>
      </div>
    );
  }

  return (
    <p className="flex h-9 items-center tabular-nums text-foreground">
      <span className="sr-only">{label}: </span>
      {formatPercent(value)}
    </p>
  );
};

export default RowValue;
