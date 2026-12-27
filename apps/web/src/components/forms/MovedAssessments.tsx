import { useEffect, useId, useRef } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { resolveCourseColor } from "../../constants/courseColors";
import type { MoveState } from "../../hooks/useMovedAssessments";
import { useAuth } from "../../contexts/AuthContext";
import { useNow } from "../../hooks/useNow";
import { movesAnswerText, movesQuestion } from "../../lib/upload/moved";
import type { MovedAssessment, MovesAnswer } from "../../types/upload";
import { dueText, inSchoolZone } from "../../utils/dueMoment";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import CourseColorDot from "../ui/CourseColorDot";

interface MovedAssessmentsProps {
  moves: MovedAssessment[];
  answer?: MovesAnswer;
  state: MoveState;
  courseColors: Record<string, string>;
  onMove: () => void;
  onKeep: () => void;
  className?: string;
}

/** Inline question and outcome for assessments an upload found on a date the saved one doesn't have. */
const MovedAssessments = ({
  moves,
  answer,
  state,
  courseColors,
  onMove,
  onKeep,
  className,
}: MovedAssessmentsProps) => {
  const now = useNow();
  const { schoolTimeZone } = useAuth();
  const questionId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const hadAnswer = useRef(Boolean(answer));

  // When an answer replaces the buttons, focus would fall back to body and break dialog keys
  useEffect(() => {
    const hasAnswer = Boolean(answer);
    if (!hadAnswer.current && hasAnswer) {
      const active = document.activeElement;
      if (
        ref.current &&
        (active === document.body || active === null || ref.current.contains(active))
      ) {
        ref.current.focus();
      }
    }
    hadAnswer.current = hasAnswer;
  }, [answer]);

  if (moves.length === 0) return null;

  if (answer) {
    const hasNotMoved = typeof answer === "object" && answer.notMoved.length > 0;
    const variant = answer === "kept" ? "default" : hasNotMoved ? "warning" : "success";
    const Icon = answer === "kept" ? Info : hasNotMoved ? CircleAlert : CircleCheck;

    return (
      <div ref={ref} tabIndex={-1} className={cn("outline-hidden", className)}>
        <Alert variant={variant}>
          <Icon aria-hidden />
          <AlertDescription className={hasNotMoved ? "text-foreground" : undefined}>
            {movesAnswerText(answer, moves, now, schoolTimeZone)}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const dateText = (due: { dueDate: string; dueTime: string }) =>
    dueText(inSchoolZone(due, schoolTimeZone), true, now);
  const text = movesQuestion(moves);
  const isMoving = state === "moving";

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby={questionId}
      className={cn("outline-hidden", className)}
    >
      <p id={questionId} role="alert" className="font-medium text-foreground wrap-anywhere">
        {text.question}
      </p>
      <ul className="mt-2 space-y-1.5">
        {moves.map((move) => (
          <li key={move.id} className="rounded-card card-p-3 bg-secondary/50">
            <p className="font-medium text-foreground wrap-anywhere">{move.assignmentName}</p>
            <p className="flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground">
              <CourseColorDot
                color={resolveCourseColor(courseColors[move.courseName], move.courseName)}
              />
              <span className="truncate">{move.courseName}</span>
            </p>
            {move.from.dueDate === null ? (
              <>
                <p className="mt-1 text-muted-foreground">No due date yet</p>
                <p className="text-foreground">Due {dateText(move.to)} in the outline</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-muted-foreground">
                  From {dateText({ ...move.from, dueDate: move.from.dueDate })}
                </p>
                <p className="text-foreground">To {dateText(move.to)}</p>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted-foreground">{text.explanation}</p>
      {state === "failed" && (
        <p role="alert" className="mt-2 text-destructive">
          That didn&apos;t go through. Check your connection and try again.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          aria-disabled={isMoving || undefined}
          onClick={() => {
            if (!isMoving) onMove();
          }}
        >
          {isMoving ? text.saving : text.yes}
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-disabled={isMoving || undefined}
          onClick={() => {
            if (!isMoving) onKeep();
          }}
        >
          {text.no}
        </Button>
      </div>
    </div>
  );
};

export default MovedAssessments;
