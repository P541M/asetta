import React, { useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { CalendarDays, CircleAlert, Info, ListChecks, Plus, X } from "lucide-react";
import { ExtractionResult, UnreadFile } from "../../types/upload";
import { alreadyThereText, uploadSummary } from "../../lib/upload/alreadyThere";
import { didMove } from "../../lib/upload/moved";
import type { MoveState } from "../../hooks/useMovedAssessments";
import { withCourseColors } from "../../utils/uploadBreakdown";
import { datesToCheckText } from "../../utils/urgency";
import MovedAssessments from "../forms/MovedAssessments";
import UnreadFilesNotice from "../forms/UnreadFilesNotice";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import CourseColorDot from "../ui/CourseColorDot";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useScrollLock } from "../../hooks/useScrollLock";

interface ExtractionSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: ExtractionResult;
  unreadFiles: UnreadFile[];
  /** Set when the upload stopped part way: the files left, and why. */
  stopped: { names: string[]; reason: string } | null;
  semesterId: string;
  courseColors: Record<string, string>;
  moveState: MoveState;
  onMove: () => void;
  onKeepBoth: () => void;
}

const COURSE_DISPLAY_LIMIT = 3;

const ExtractionSuccessModal: React.FC<ExtractionSuccessModalProps> = ({
  isOpen,
  onClose,
  result,
  unreadFiles,
  stopped,
  semesterId,
  courseColors,
  moveState,
  onMove,
  onKeepBoth,
}) => {
  const router = useRouter();

  useScrollLock(isOpen);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose, isOpen);

  if (!isOpen) return null;

  const handleViewAssessments = () => {
    onClose();
    router.push(`/dashboard/${semesterId}/assessments`);
  };

  const handleGoToCalendar = () => {
    onClose();
    router.push(`/dashboard/${semesterId}/calendar`);
  };

  const nothingRead = result.processedFiles === 0;
  const alreadyThere = alreadyThereText(result);
  const nothingNew = alreadyThere !== null && result.totalAssessments === 0;
  const isAsking = Boolean(result.moves?.length) && !result.movesAnswer;
  const title = stopped
    ? "Some files are left to upload"
    : nothingRead
      ? "Nothing was added"
      : nothingNew && !didMove(result)
        ? "Nothing new to add"
        : "Extraction complete";
  const hiddenCourseCount = (result.courseBreakdown?.length ?? 0) - COURSE_DISPLAY_LIMIT;
  const datesToCheck = result.datesToCheck ?? 0;

  const modalContent = (
    <div
      className="fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-sm overflow-y-auto surface-30 surface-inset-5 bg-card shadow-lg outline-hidden"
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-1">
          <h3 className="text-heading text-foreground">{title}</h3>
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
        <div className="px-5 pb-5">
          {stopped && (
            <Alert variant="warning" className="mb-4">
              <CircleAlert aria-hidden />
              <AlertTitle>
                {stopped.names.length === 1
                  ? "1 file is left"
                  : `${stopped.names.length} files are left`}
              </AlertTitle>
              <AlertDescription className="space-y-2 text-foreground">
                <ul className="font-semibold wrap-anywhere">
                  {stopped.names.map((name, index) => (
                    <li key={index}>{name}</li>
                  ))}
                </ul>
                <p>{stopped.reason}</p>
                <p>
                  {stopped.names.length === 1
                    ? "It's still in the list on this page, so you can send just that one."
                    : "They're still in the list on this page, so you can send just those."}
                </p>
              </AlertDescription>
            </Alert>
          )}

          {!nothingRead && (
            <>
              <p className="text-body text-muted-foreground">
                {stopped
                  ? uploadSummary(result)
                  : nothingNew
                    ? alreadyThere
                    : ["Your course outline has been processed.", alreadyThere]
                        .filter(Boolean)
                        .join(" ")}
              </p>

              {result.moves && result.moves.length > 0 && (
                <MovedAssessments
                  moves={result.moves}
                  answer={result.movesAnswer}
                  state={moveState}
                  courseColors={courseColors}
                  onMove={onMove}
                  onKeep={onKeepBoth}
                  className="mt-4"
                />
              )}

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-card card-p-3 bg-secondary/50 text-center">
                  <div className="text-figure tabular-nums text-foreground">
                    {result.processedFiles}
                  </div>
                  <div className="text-meta text-muted-foreground">
                    File{result.processedFiles !== 1 ? "s" : ""} processed
                  </div>
                </div>
                <div className="rounded-card card-p-3 bg-secondary/50 text-center">
                  <div className="text-figure tabular-nums text-foreground">
                    {result.totalAssessments}
                  </div>
                  <div className="text-meta text-muted-foreground">
                    Assessment{result.totalAssessments !== 1 ? "s" : ""} added
                  </div>
                </div>
              </div>
            </>
          )}

          {result.courseBreakdown && result.courseBreakdown.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-meta text-muted-foreground">Courses detected</p>
              <div className="rounded-card card-p-1.5 bg-secondary/50">
                {withCourseColors(result.courseBreakdown, courseColors)
                  .slice(0, COURSE_DISPLAY_LIMIT)
                  .map((course, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-2 px-2.5 py-2"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <CourseColorDot color={course.color} />
                        <span className="truncate text-body font-medium text-foreground">
                          {course.courseName}
                        </span>
                      </span>
                      <span className="shrink-0 text-meta text-muted-foreground">
                        {course.assessmentCount} assessment{course.assessmentCount !== 1 ? "s" : ""}
                      </span>
                    </div>
                  ))}
                {hiddenCourseCount > 0 && (
                  <p className="px-2.5 py-2 text-center text-meta text-muted-foreground">
                    and {hiddenCourseCount} other{hiddenCourseCount !== 1 ? "s" : ""}
                  </p>
                )}
              </div>
            </div>
          )}

          <UnreadFilesNotice files={unreadFiles} className="mt-4" />

          {!nothingNew && !nothingRead && (
            <Alert variant={datesToCheck > 0 ? "warning" : "default"} className="mt-4">
              {datesToCheck > 0 ? <CircleAlert aria-hidden /> : <Info aria-hidden />}
              <AlertTitle>
                {datesToCheck > 0 ? datesToCheckText(datesToCheck) : "Review your data"}
              </AlertTitle>
              <AlertDescription
                className={datesToCheck > 0 ? "text-foreground" : "text-muted-foreground"}
              >
                {datesToCheck > 0
                  ? `${
                      datesToCheck === 1
                        ? "The outline gave no clear date for it, so it has today's date and gets no reminder until you set the right one."
                        : "The outline gave no clear date for them, so they have today's date and get no reminders until you set the right ones."
                    } Check the other dates and weights too.`
                  : "Dates and weights read from a PDF can be wrong. Check each assessment against your outline."}
              </AlertDescription>
            </Alert>
          )}

          {nothingRead ? (
            <Button type="button" className="mt-5 w-full" onClick={onClose}>
              Got it
            </Button>
          ) : (
            <div className="mt-5 space-y-2">
              <Button
                type="button"
                variant={isAsking ? "secondary" : "default"}
                className="w-full"
                onClick={handleViewAssessments}
              >
                <ListChecks aria-hidden />
                Review your assessments
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  <Plus aria-hidden />
                  Add more
                </Button>
                <Button type="button" variant="secondary" onClick={handleGoToCalendar}>
                  <CalendarDays aria-hidden />
                  Calendar
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={onClose}
              >
                I&apos;ll do this later
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};

export default ExtractionSuccessModal;
