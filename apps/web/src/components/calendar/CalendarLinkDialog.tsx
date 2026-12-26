import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, X } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useCalendarLink, type CalendarLinkAction } from "../../hooks/useCalendarLink";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useScrollLock } from "../../hooks/useScrollLock";
import ConfirmationModal from "../common/ConfirmationModal";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import LoadingSpinner from "../ui/LoadingSpinner";

interface CalendarLinkDialogProps {
  onClose: () => void;
}

const ACTION_ERROR_MESSAGES: Record<CalendarLinkAction, string> = {
  turnOn: "The link wasn't created. Try again.",
  replace: "The link wasn't replaced. Try again.",
  turnOff: "The link wasn't turned off. Try again.",
};

/**
 * Manages the student's private calendar subscription link across every semester: view, copy,
 * create, replace, or turn off.
 */
const CalendarLinkDialog = ({ onClose }: CalendarLinkDialogProps) => {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const inputId = useId();
  const warningId = useId();

  const { status, url, pending, actionFailed, reload, turnOn, replace, turnOff } =
    useCalendarLink(user);
  const [confirmAction, setConfirmAction] = useState<"replace" | "turnOff" | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  useScrollLock();
  useDialogFocus(dialogRef, onClose);

  // When an action disables or removes the focused button, keep focus inside the dialog
  useEffect(() => {
    if (confirmAction !== null) return;
    const element = dialogRef.current;
    if (element && !element.contains(document.activeElement)) {
      element.focus();
    }
  }, [status, url, pending, actionFailed, confirmAction]);

  const handleTurnOn = async () => {
    setStatusMessage("");
    const ok = await turnOn();
    if (ok) setStatusMessage("Link created.");
  };

  const handleCopy = async () => {
    if (!url) return;
    setStatusMessage("");
    try {
      await navigator.clipboard.writeText(url);
      setStatusMessage("Link copied.");
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setStatusMessage("Couldn't copy the link. It's selected, so you can copy it yourself.");
    }
  };

  const handleConfirmReplace = async () => {
    setConfirmAction(null);
    setStatusMessage("");
    const ok = await replace();
    if (ok) setStatusMessage("Link replaced. The old one has stopped working.");
  };

  const handleConfirmTurnOff = async () => {
    setConfirmAction(null);
    setStatusMessage("");
    const ok = await turnOff();
    if (ok) setStatusMessage("Link turned off.");
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4"
        onClick={onClose}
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
          <div className="flex items-center justify-between gap-3 px-5 pt-5">
            <h3 id={titleId} className="text-heading text-foreground">
              Calendar link
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              onClick={onClose}
              aria-label="Close"
            >
              <X aria-hidden />
            </Button>
          </div>

          {/* At the top, with its line kept free: a message under the buttons can be scrolled out of
              sight, and one that appears here must not move the button just pressed */}
          <p role="status" className="min-h-8 px-5 pb-2 text-body text-muted-foreground">
            {statusMessage}
          </p>

          <div className="space-y-4 px-5 pb-5">
            {status === "loading" && (
              <div className="show-after-200 flex justify-center py-6">
                <LoadingSpinner size="sm" />
              </div>
            )}

            {status === "failed" && (
              <div className="space-y-4">
                <Alert variant="destructive">
                  <CircleAlert aria-hidden />
                  <AlertDescription>
                    Couldn&apos;t load your calendar link. Try again.
                  </AlertDescription>
                </Alert>
                <div className="flex justify-end">
                  <Button type="button" variant="secondary" onClick={() => void reload()}>
                    Try again
                  </Button>
                </div>
              </div>
            )}

            {status === "ready" && url === null && (
              <>
                <p className="text-body text-foreground">
                  Add your deadlines to Google Calendar, Outlook or Apple Calendar with a private
                  link. It covers every semester, including ones you add later. Changes you make
                  here show up there too, though that can take a day or more.
                </p>
                <p className="text-body text-muted-foreground">
                  Anyone who has the link can see your assessment names, courses, due dates and
                  weights. Your marks, notes and statuses are never in it.
                </p>
                <p className="text-body text-muted-foreground">
                  If you already imported an exported file, you&apos;ll see those deadlines twice
                  until you delete the old events.
                </p>
                {actionFailed && (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden />
                    <AlertDescription>{ACTION_ERROR_MESSAGES[actionFailed]}</AlertDescription>
                  </Alert>
                )}
                <div className="flex justify-end pt-1">
                  <Button type="button" onClick={handleTurnOn} disabled={pending !== null}>
                    {pending === "turnOn" ? "Creating..." : "Create link"}
                  </Button>
                </div>
              </>
            )}

            {status === "ready" && url !== null && (
              <>
                <div className="space-y-2">
                  <Label htmlFor={inputId}>Your private link</Label>
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                    <Input
                      ref={inputRef}
                      id={inputId}
                      value={url}
                      readOnly
                      autoComplete="off"
                      spellCheck={false}
                      aria-describedby={warningId}
                      onFocus={(e) => e.currentTarget.select()}
                      className="min-w-0 flex-1"
                    />
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleCopy}
                      disabled={pending !== null}
                      className="shrink-0"
                    >
                      Copy
                    </Button>
                  </div>
                  <p id={warningId} className="text-body text-foreground">
                    Anyone who has this link can see your assessment names, courses, due dates and
                    weights, so keep it to yourself. Your marks, notes and statuses are never in it.
                  </p>
                </div>

                <p className="text-body text-muted-foreground">
                  In your calendar app, look for adding a calendar from a URL or subscribing to one,
                  then paste this link. In Google Calendar, do this on a computer.
                </p>
                <p className="text-body text-muted-foreground">
                  Changes you make here show up in your calendar on their own, but that can take a
                  day or more. Some apps don&apos;t show alerts for subscribed calendars. Dates you
                  still need to check are left out.
                </p>
                <p className="text-body text-muted-foreground">
                  If you already imported an exported file, you&apos;ll see those deadlines twice
                  until you delete the old events.
                </p>

                {actionFailed && (
                  <Alert variant="destructive">
                    <CircleAlert aria-hidden />
                    <AlertDescription>{ACTION_ERROR_MESSAGES[actionFailed]}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirmAction("turnOff")}
                    disabled={pending !== null}
                  >
                    {pending === "turnOff" ? "Turning off..." : "Turn off"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setConfirmAction("replace")}
                    disabled={pending !== null}
                  >
                    {pending === "replace" ? "Replacing..." : "Replace link"}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Rendered as siblings of the backdrop so each dialog handles its own Escape and Tab */}
      <ConfirmationModal
        isOpen={confirmAction === "replace"}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmReplace}
        title="Replace your link?"
        message="The old link stops working right away. Calendars that use it stop updating until you add the new one."
        confirmText="Replace link"
        variant="primary"
      />
      <ConfirmationModal
        isOpen={confirmAction === "turnOff"}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirmTurnOff}
        title="Turn off your link?"
        message="The link stops working right away, and calendars that use it stop updating. Events may stay in them until you remove the calendar there. If you turn it on again, you'll get a different link."
        confirmText="Turn off"
        variant="danger"
      />
    </>,
    document.body,
  );
};

export default CalendarLinkDialog;
