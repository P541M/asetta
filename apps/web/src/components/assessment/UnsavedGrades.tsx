import { useCallback, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";

interface UnsavedGradesProps {
  /** What isn't saved (`unsavedGradesText`), or null when everything is. */
  message: string | null;
  onRetry: () => void;
}

/** The marks and weights a save was refused for, until they are saved. */
const UnsavedGrades = ({ message, onRetry }: UnsavedGradesProps) => {
  const place = useRef<HTMLDivElement>(null);

  // The button goes once the save works. Focus stays here, or the keyboard would start over at the
  // top of the page.
  const keepFocus = useCallback(
    (button: HTMLButtonElement) => () => {
      if (document.activeElement === button) place.current?.focus({ preventScroll: true });
    },
    [],
  );

  return (
    <div ref={place} tabIndex={-1} className="outline-hidden">
      {message && (
        <Alert variant="destructive" className="mb-6">
          <CircleAlert aria-hidden />
          <AlertDescription className="wrap-anywhere">
            {message}
            <div className="mt-2">
              <Button
                ref={keepFocus}
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRetry}
                className="text-destructive"
              >
                Try again
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
};

export default UnsavedGrades;
