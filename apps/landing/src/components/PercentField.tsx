import { useRef, useState } from "react";
import { parseFraction, parsePercent } from "@/lib/grades";
import { cn } from "@/lib/utils";

interface PercentFieldProps {
  /** Null while the field is empty. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** Whether the field holds a mark, which can be typed as a fraction ("17/20"). */
  isMark?: boolean;
  id?: string;
  /** The field's name for a screen reader, when no visible label points at it. */
  label?: string;
  placeholder?: string;
  className?: string;
}

/**
 * A percentage field in the platform's filled style, with "%" after it. While it is being edited it
 * keeps exactly what was typed, so "72." stays put while the caret is after the dot; once left it
 * shows its value. Text that isn't a number leaves the value the field had when it was entered, and
 * a fraction is worked out only when the field is left, since "17/2" is a step toward "17/20".
 */
export default function PercentField({
  value,
  onChange,
  isMark = false,
  id,
  label,
  placeholder,
  className,
}: PercentFieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const valueBefore = useRef(value);

  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={typed ?? value ?? ""}
        onFocus={() => {
          valueBefore.current = value;
        }}
        onChange={(event) => {
          const raw = event.target.value;
          setTyped(raw);
          onChange(raw === "" ? null : (parsePercent(raw) ?? valueBefore.current));
        }}
        onBlur={() => {
          const percentage = isMark && typed !== null ? parseFraction(typed) : null;
          if (percentage !== null) onChange(percentage);
          setTyped(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        placeholder={placeholder}
        aria-label={label}
        className="h-10 w-18 rounded-control bg-fill px-3 text-ink tabular-nums transition-colors duration-150 placeholder:text-muted focus:bg-page focus:outline-1 focus:outline-ring"
      />
      <span className="text-muted" aria-hidden>
        %
      </span>
    </span>
  );
}
