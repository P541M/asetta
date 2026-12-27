import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The browser's own select in `Input`'s look, for a list too long for a menu: it has type-to-find
 * on a keyboard and the phone's own picker.
 */
const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          "h-11 w-full appearance-none truncate rounded-control bg-input py-2 pr-10 pl-4 text-body text-foreground outline-hidden",
          "transition-[background-color,box-shadow] duration-150",
          "focus-visible:bg-card focus-visible:ring-1 focus-visible:ring-ring dark:focus-visible:bg-input",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
    </div>
  ),
);
NativeSelect.displayName = "NativeSelect";

export { NativeSelect };
