import * as React from "react";
import { cn } from "@/lib/utils";

/** Asetta text area: `Input`'s filled, borderless recipe, tall and resizable downwards. */
const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      className={cn(
        "flex min-h-40 w-full resize-y rounded-control bg-input px-4 py-3 text-body text-foreground outline-hidden",
        "transition-[background-color,box-shadow] duration-150",
        "placeholder:text-muted-foreground",
        // As in `Input`: the dark fill is already the brighter surface
        "focus-visible:bg-card focus-visible:ring-1 focus-visible:ring-ring dark:focus-visible:bg-input",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export { Textarea };
