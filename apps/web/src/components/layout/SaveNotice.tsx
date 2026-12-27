import { useCallback, useId, useRef, useState } from "react";
import { CircleAlert, CloudOff, X } from "lucide-react";
import { NOT_SAVED_OFFLINE_TEXT } from "../../constants/saveNotice";
import { useAuth } from "../../contexts/AuthContext";
import { dismissRefused, useSaveState } from "../../hooks/pendingWrites";
import { retryNotes, useNoteSaveState } from "../../hooks/useNoteSave";
import { unsavedNotesText } from "../../utils/notes";
import { refusedText } from "../../utils/refusedWrites";
import { Button } from "../ui/button";

/**
 * Floating notice for changes waiting on the device ("Not saved yet, you're offline.") and for
 * changes the server refused after a form closed or the tab reopened, a note among them until it is
 * saved. Fixed over the bottom of the page area so showing it never moves anything on screen.
 */
const SaveNotice = () => {
  const { user } = useAuth();
  const { isWaiting, refused } = useSaveState(user?.uid ?? null);
  const [wasWaiting, setWasWaiting] = useState(false);
  const [announceSaved, setAnnounceSaved] = useState(false);
  const { refused: refusedNotes, isSaved: isNoteSaved } = useNoteSaveState();
  const notesMessageId = useId();
  const place = useRef<HTMLDivElement>(null);

  // The button goes once the save works. Focus stays here, or the keyboard would start over at the
  // top of the page.
  const keepFocus = useCallback(
    (button: HTMLButtonElement) => () => {
      if (document.activeElement === button) place.current?.focus({ preventScroll: true });
    },
    [],
  );

  if (isWaiting !== wasWaiting) {
    setWasWaiting(isWaiting);
    setAnnounceSaved(!isWaiting && refused.length === 0 && refusedNotes.length === 0);
  }
  if ((refused.length > 0 || refusedNotes.length > 0) && announceSaved) {
    setAnnounceSaved(false);
  }

  const refusedMessage = refusedText(refused);
  const isSavingNotes = refusedNotes.length > 0 && refusedNotes.every((note) => note.isSaving);
  // Tried again offline, a note waits on the device like any other change
  const notesMessage = isWaiting && isSavingNotes ? null : unsavedNotesText(refusedNotes);
  const hasVisibleNotice = isWaiting || refusedMessage !== null || notesMessage !== null;

  return (
    <div
      ref={place}
      tabIndex={-1}
      data-save-notice={hasVisibleNotice ? "" : undefined}
      className="pointer-events-none fixed outline-hidden right-[var(--scroll-lock-strip,0px)] bottom-[calc(3.5rem+max(1rem,env(safe-area-inset-bottom))+var(--notice-lift,0px))] left-0 z-40 flex flex-col items-center gap-2 px-4 pb-2 lg:left-[var(--sidebar-width,0px)] lg:bottom-[var(--notice-lift,0px)] lg:pb-safe"
    >
      {refusedMessage && (
        <div
          role="alert"
          className="pointer-events-auto flex max-w-full items-center gap-2 surface-16 surface-p-2.5 bg-popover px-4 shadow-lg ring-1 ring-foreground/10 motion-safe:animate-fade-in"
        >
          <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
          <p className="text-body font-medium text-destructive">{refusedMessage}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={dismissRefused}
            aria-label="Dismiss"
            className="text-muted-foreground"
          >
            <X aria-hidden />
          </Button>
        </div>
      )}

      {notesMessage && (
        <div className="pointer-events-auto flex max-w-full items-center gap-2 surface-16 surface-p-2.5 bg-popover pl-4 shadow-lg ring-1 ring-foreground/10 motion-safe:animate-fade-in">
          <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
          {/* Only the text is the alert: with the button in it, a screen reader reads both again */}
          <p
            id={notesMessageId}
            role="alert"
            className="line-clamp-3 min-w-0 text-body font-medium text-destructive wrap-anywhere"
          >
            {isSavingNotes
              ? refusedNotes.length === 1
                ? "Saving your note..."
                : "Saving your notes..."
              : notesMessage}
          </p>
          <Button
            ref={keepFocus}
            type="button"
            variant="ghost"
            size="sm"
            onClick={retryNotes}
            aria-disabled={isSavingNotes}
            aria-describedby={notesMessageId}
            className="shrink-0 max-lg:h-11"
          >
            Try again
          </Button>
        </div>
      )}

      {/* Always mounted so screen readers announce status changes */}
      <div role="status" className={isWaiting ? undefined : "sr-only"}>
        {isWaiting ? (
          <div className="flex max-w-full items-center gap-2 surface-16 surface-p-2.5 bg-popover px-4 shadow-lg ring-1 ring-foreground/10 motion-safe:animate-fade-in">
            <CloudOff className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="text-body text-muted-foreground">{NOT_SAVED_OFFLINE_TEXT}</span>
          </div>
        ) : announceSaved ? (
          "Your changes are saved."
        ) : isNoteSaved ? (
          "Your note is saved."
        ) : null}
      </div>
    </div>
  );
};

export default SaveNotice;
