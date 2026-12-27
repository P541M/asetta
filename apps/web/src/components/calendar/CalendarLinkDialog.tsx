import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, X } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useCalendarLink, type CalendarLinkAction } from "../../hooks/useCalendarLink";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useScrollLock } from "../../hooks/useScrollLock";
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

const QUESTIONS = {
  replace: {
    title: "Replace your link?",
    message: "Calendars using the old link stop updating until you add the new one.",
    confirm: "Replace link",
  },
  turnOff: {
    title: "Turn off your link?",
    message: "Calendars using this link stop updating. Turning it on again gives you a new link.",
    confirm: "Turn off",
  },
} as const;

/**
 * Manages the student's private calendar subscription link across every semester: view, copy,
 * create, replace, or turn off.
 */
const CalendarLinkDialog = ({ onClose }: CalendarLinkDialogProps) => {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const turnOffRef = useRef<HTMLButtonElement>(null);
  const replaceRef = useRef<HTMLButtonElement>(null);
  const lastQuestion = useRef<"replace" | "turnOff" | null>(null);
  const titleId = useId();
  const messageId = useId();
  const inputId = useId();
  const warningId = useId();

  const { status, url, pending, actionFailed, reload, turnOn, replace, turnOff } =
    useCalendarLink(user);
  const [confirmAction, setConfirmAction] = useState<"replace" | "turnOff" | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  const question = confirmAction && QUESTIONS[confirmAction];
  const dismiss = () => (confirmAction ? setConfirmAction(null) : onClose());
  const ask = (action: "replace" | "turnOff") => {
    setStatusMessage("");
    setConfirmAction(action);
  };

  useScrollLock();
  useDialogFocus(dialogRef, dismiss);

  // The button just pressed is gone or disabled by now: a question takes the focus, and leaving it
  // gives the focus back to the button that asked
  useEffect(() => {
    const left = confirmAction === null ? lastQuestion.current : null;
    lastQuestion.current = confirmAction;
    const asked = left && (left === "replace" ? replaceRef : turnOffRef).current;
    if (asked && !asked.disabled) {
      asked.focus();
      return;
    }
    const element = dialogRef.current;
    if (element && !element.contains(document.activeElement)) element.focus();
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
      setStatusMessage("Couldn't copy it. The link is selected, so you can copy it yourself.");
    }
  };

  const handleConfirmReplace = async () => {
    setConfirmAction(null);
    setStatusMessage("");
    const ok = await replace();
    if (ok) setStatusMessage("Link replaced.");
  };

  const handleConfirmTurnOff = async () => {
    setConfirmAction(null);
    setStatusMessage("");
    const ok = await turnOff();
    if (ok) setStatusMessage("Link turned off.");
  };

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
        aria-describedby={question ? messageId : undefined}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto surface-30 surface-inset-5 bg-card shadow-lg outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <h3 id={titleId} className="text-heading text-foreground">
            {question ? question.title : "Calendar link"}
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
                See your deadlines from every semester in Google Calendar, Outlook or Apple
                Calendar.
              </p>
              <p className="text-body text-muted-foreground">
                Anyone with the link can see your courses, deadlines and weights, but not your marks
                or notes.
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

          {question && (
            <>
              <p id={messageId} className="text-body text-muted-foreground">
                {question.message}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={dismiss}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={confirmAction === "turnOff" ? "destructive" : "default"}
                  onClick={
                    confirmAction === "turnOff" ? handleConfirmTurnOff : handleConfirmReplace
                  }
                >
                  {question.confirm}
                </Button>
              </div>
            </>
          )}

          {!question && status === "ready" && url !== null && (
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
                  Keep it private: it shows your courses, deadlines and weights, but not your marks
                  or notes.
                </p>
              </div>

              <p className="text-body text-muted-foreground">
                Add it by URL in your calendar app (Google Calendar: on a computer). Updates can
                take a day or more, and dates to check are left out.
              </p>

              {actionFailed && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden />
                  <AlertDescription>{ACTION_ERROR_MESSAGES[actionFailed]}</AlertDescription>
                </Alert>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button
                  ref={turnOffRef}
                  type="button"
                  variant="ghost"
                  onClick={() => ask("turnOff")}
                  disabled={pending !== null}
                >
                  {pending === "turnOff" ? "Turning off..." : "Turn off"}
                </Button>
                <Button
                  ref={replaceRef}
                  type="button"
                  variant="secondary"
                  onClick={() => ask("replace")}
                  disabled={pending !== null}
                >
                  {pending === "replace" ? "Replacing..." : "Replace link"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CalendarLinkDialog;
