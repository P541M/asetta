import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { APP_SHELL_ID } from "../../constants/appShell";
import { isOnlyWayBack, type DeleteNotice } from "../../hooks/deleteUndo";
import { Button } from "./button";

// Long enough to notice and reach, short enough that it doesn't linger over the list
const SHOWN_FOR_MS = 8000;

interface UndoNoticeProps {
  notice: DeleteNotice | null;
  onUndo: () => void;
  onDismiss: () => void;
}

/**
 * What a delete did, with Undo, floating over the bottom of the page as the save bar does (above
 * the bottom bar on a phone). It takes the focus, since the row that had it is gone, and goes after
 * a few seconds, but not while the pointer rests on it or the keyboard is in it: a keyboard user
 * keeps it until they move on or press Escape. A refused undo, and a notice that says it stays, last
 * until used or dismissed.
 */
const UndoNotice = ({ notice, onUndo, onDismiss }: UndoNoticeProps) => {
  const [isHeld, setIsHeld] = useState(false);
  const messageId = useId();
  const undoButton = useRef<HTMLButtonElement>(null);
  // What the student used last, since browsers disagree on `:focus-visible` for focus moved by code
  const usingKeyboard = useRef(false);

  useEffect(() => {
    const keyboard = () => (usingKeyboard.current = true);
    const pointer = () => (usingKeyboard.current = false);
    document.addEventListener("keydown", keyboard, true);
    document.addEventListener("pointerdown", pointer, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      document.removeEventListener("pointerdown", pointer, true);
    };
  }, []);

  useEffect(() => {
    if (!notice || isHeld || notice.stays || isOnlyWayBack(notice)) return;
    const timer = window.setTimeout(onDismiss, SHOWN_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [notice, isHeld, onDismiss]);

  useEffect(() => {
    if (!notice?.action) return;
    // A refused undo can come back late: never take the focus from what the student is doing now
    if (notice.isError && document.activeElement !== document.body) return;
    undoButton.current?.focus();
  }, [notice]);

  if (!notice) return null;

  return createPortal(
    <div
      data-bottom-notice
      className="pointer-events-none fixed right-[var(--scroll-lock-strip,0px)] bottom-[calc(3.5rem+max(1rem,env(safe-area-inset-bottom)))] left-0 z-40 flex justify-center px-4 pb-2 motion-safe:transition-[left] motion-safe:duration-200 motion-safe:ease-out lg:bottom-0 lg:left-(--sidebar-width) lg:pb-safe"
    >
      <div
        role="status"
        onPointerEnter={() => setIsHeld(true)}
        onPointerLeave={() => setIsHeld(false)}
        // Only the keyboard's focus holds it: focus moved here after a click would hold it forever
        onFocus={() => setIsHeld(usingKeyboard.current)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setIsHeld(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDismiss();
        }}
        className="pointer-events-auto flex max-w-full items-center gap-1 surface-16 surface-p-2.5 bg-popover pl-5 shadow-lg ring-1 ring-foreground/10 motion-safe:animate-fade-in"
      >
        <p
          id={messageId}
          className={cn(
            "flex min-h-10 min-w-0 items-center gap-2 text-body font-medium",
            notice.isError ? "text-destructive" : "text-foreground",
          )}
        >
          {notice.isError && <CircleAlert className="size-4 shrink-0" aria-hidden />}
          <span className={notice.isError ? "line-clamp-3 wrap-anywhere" : "truncate"}>
            {notice.message}
          </span>
        </p>
        {notice.action && (
          <Button
            ref={undoButton}
            type="button"
            variant="ghost"
            onClick={onUndo}
            aria-describedby={messageId}
            className="ml-2"
          >
            {notice.action}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-muted-foreground"
        >
          <X aria-hidden />
        </Button>
      </div>
    </div>,
    // Not `body`, which doesn't have `--sidebar-width`
    document.getElementById(APP_SHELL_ID) ?? document.body,
  );
};

export default UndoNotice;
