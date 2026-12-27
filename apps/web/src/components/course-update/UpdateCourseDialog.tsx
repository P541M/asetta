import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useNow } from "../../hooks/useNow";
import { useScrollLock } from "../../hooks/useScrollLock";
import type { CourseUpdate } from "../../hooks/useCourseUpdate";
import { differenceCount, differencesText, nothingToReview } from "../../utils/courseUpdateText";
import { Button } from "../ui/button";
import UpdateReview from "./UpdateReview";
import UpdateSourceForm from "./UpdateSourceForm";

interface UpdateCourseDialogProps {
  update: CourseUpdate;
  courseName: string;
}

/**
 * A new outline or a message, compared with one course. Once there is something to lose, only a
 * deliberate button closes it: Escape and a click outside do nothing.
 */
const UpdateCourseDialog = ({ update, courseName }: UpdateCourseDialogProps) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const now = useNow();
  const { stage, review, close } = update;

  const nothing =
    stage.name === "review" && review
      ? nothingToReview(review.lines, stage.answer, courseName)
      : null;
  const isPickedOrTyped = update.file !== null || update.text.trim() !== "";
  const canDismiss =
    stage.name === "form" ? !isPickedOrTyped : stage.name === "left" || nothing !== null;
  const dismiss = () => {
    if (canDismiss) close();
  };

  useScrollLock();
  useDialogFocus(dialogRef, dismiss, true, close);

  // Each stage removes or turns off the button that was pressed
  useEffect(() => {
    const element = dialogRef.current;
    if (element && !element.contains(document.activeElement)) element.focus();
  }, [stage]);

  let title = `Update ${courseName}`;
  if (stage.name === "review") title = nothing?.title ?? "Review the changes";
  if (stage.name === "left") title = "Some changes weren't made";

  const isReading = stage.name === "reading";
  let status = "";
  if (isReading) status = `Reading the ${update.kind}...`;
  if (review && !nothing) status = differencesText(differenceCount(review.lines));

  const done = (
    <div className="flex justify-end">
      <Button type="button" onClick={close}>
        Done
      </Button>
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4"
      onClick={dismiss}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto surface-30 surface-inset-5 bg-card shadow-lg outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <h3 id={titleId} className="min-w-0 text-heading text-foreground wrap-anywhere">
            {title}
          </h3>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            onClick={close}
            aria-label="Close"
          >
            <X aria-hidden />
          </Button>
        </div>

        <div className="space-y-4 px-5 pb-5">
          {/* Always here, so a screen reader hears it change */}
          <p
            role="status"
            className={cn(
              isReading ? "flex items-center gap-2 text-body text-foreground" : "sr-only",
            )}
          >
            {isReading && <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden />}
            {status}
          </p>

          {stage.name === "form" && <UpdateSourceForm update={update} stop={stage.stop} />}

          {isReading && (
            <>
              <p className="text-body text-muted-foreground">This can take up to a minute.</p>
              <div className="flex justify-end">
                <Button type="button" variant="ghost" onClick={close}>
                  Cancel
                </Button>
              </div>
            </>
          )}

          {stage.name === "review" && nothing && (
            <>
              {nothing.text.map((line) => (
                <p key={line} className="text-body text-muted-foreground wrap-anywhere">
                  {line}
                </p>
              ))}
              {done}
            </>
          )}

          {stage.name === "review" && review && !nothing && (
            <UpdateReview
              update={update}
              courseName={courseName}
              answer={stage.answer}
              saved={stage.saved}
              lines={review.lines}
              ticks={review.ticks}
              isApplying={stage.isApplying}
              failure={stage.failure}
              now={now}
            />
          )}

          {stage.name === "left" && (
            <>
              <p className="text-body text-muted-foreground">
                These were changed, added or deleted since you started, so they were left alone:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-body text-foreground">
                {stage.names.map((name, index) => (
                  <li key={index} className="wrap-anywhere">
                    {name}
                  </li>
                ))}
              </ul>
              {done}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default UpdateCourseDialog;
