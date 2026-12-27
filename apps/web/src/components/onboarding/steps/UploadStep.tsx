import React, { useEffect, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useAuth } from "../../../contexts/AuthContext";
import { useOnboarding } from "../../../contexts/OnboardingContext";
import { useCourseColors } from "../../../hooks/useCourseColors";
import { useMovedAssessments } from "../../../hooks/useMovedAssessments";
import { alreadyThereText } from "../../../lib/upload/alreadyThere";
import { didMove } from "../../../lib/upload/moved";
import { resolveCourseColor } from "../../../constants/courseColors";
import { StepNavigation } from "../ui/StepNavigation";
import { OnboardingUploadForm } from "../OnboardingUploadForm";
import MovedAssessments from "../../forms/MovedAssessments";
import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";
import CourseColorPicker from "../../ui/CourseColorPicker";
import { countOf } from "../../../utils/text";

export function UploadStep() {
  const { user } = useAuth();
  const { state, setUploadComplete, answerMoves, setUploading } = useOnboarding();
  const [colorError, setColorError] = useState<string | null>(null);

  // The upload runs in this step, so leaving it ends the upload and its status has to clear
  useEffect(() => () => setUploading(false), [setUploading]);

  const {
    courseColors,
    setCourseColor,
    loading: colorsLoading,
  } = useCourseColors(user, state.createdSemesterId ?? "");
  const {
    state: moveState,
    move: moveDates,
    keep: keepBothDates,
  } = useMovedAssessments(state.createdSemesterId ?? "", state.extractionResults, answerMoves);

  const handleColorSelect = async (courseName: string, color: string) => {
    setColorError(null);
    try {
      await setCourseColor(courseName, color);
    } catch (error) {
      console.error("Error saving course color:", error);
      setColorError("Failed to save course color. Please try again.");
    }
  };

  const alreadyThere = state.extractionResults && alreadyThereText(state.extractionResults);
  const nothingNew = Boolean(alreadyThere) && state.extractionResults?.totalAssessments === 0;
  const isAsking =
    Boolean(state.extractionResults?.moves?.length) && !state.extractionResults?.movesAnswer;
  const isMoving = moveState === "moving";
  const courseBreakdown = state.extractionResults?.courseBreakdown ?? state.savedCourses;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 text-center">
        <h2 className="mb-2 text-title text-foreground">Upload your course outlines</h2>
        <p className="mx-auto max-w-2xl text-muted-foreground">
          Every due date and weight in them is added for you to check.
        </p>
      </div>

      {state.createdSemesterId && (
        <div className="mb-8">
          <OnboardingUploadForm
            semesterId={state.createdSemesterId}
            shownResult={state.extractionResults}
            onUploadSuccess={setUploadComplete}
            onBusyChange={setUploading}
          />
        </div>
      )}

      {state.hasCompletedUpload && state.extractionResults && (
        <Alert variant="success" className="mb-8">
          <CircleCheck aria-hidden />
          <AlertTitle>
            {nothingNew && !didMove(state.extractionResults)
              ? "Nothing new to add"
              : state.extractionResults.filesLeft
                ? "Added so far"
                : "Upload successful"}
          </AlertTitle>
          <AlertDescription>
            {!nothingNew &&
              `Added ${countOf(state.extractionResults.totalAssessments, "assessment")} from ${countOf(
                state.extractionResults.processedFiles,
                "file",
              )}. `}
            {alreadyThere}
          </AlertDescription>
        </Alert>
      )}

      {/* The files being sent can change what there is to ask */}
      {state.hasCompletedUpload &&
        !state.isUploading &&
        state.extractionResults?.moves &&
        state.extractionResults.moves.length > 0 && (
          <MovedAssessments
            moves={state.extractionResults.moves}
            answer={state.extractionResults.movesAnswer}
            state={moveState}
            courseColors={courseColors}
            onMove={moveDates}
            onKeep={keepBothDates}
            className="mb-8"
          />
        )}

      {/* Course colors: each detected course gets a stable default; the
          leading swatch button opens the picker */}
      {state.hasCompletedUpload && state.createdSemesterId && courseBreakdown.length > 0 && (
        <div className="mb-8">
          <p className="mb-2 text-meta text-muted-foreground">Courses detected</p>
          <div className="rounded-card card-p-1.5 bg-secondary/50">
            {courseBreakdown.map((course) => (
              <div
                key={course.courseName}
                className="flex items-center justify-between gap-2 px-1.5 py-1"
              >
                <span className="flex min-w-0 items-center gap-1">
                  <CourseColorPicker
                    value={resolveCourseColor(courseColors[course.courseName], course.courseName)}
                    onSelect={(newColor) => handleColorSelect(course.courseName, newColor)}
                    ariaLabel={`Change color for ${course.courseName}`}
                    variant="swatch"
                    className={colorsLoading ? "invisible" : undefined}
                  />
                  <span className="truncate text-body font-medium text-foreground">
                    {course.courseName}
                  </span>
                </span>
                <span className="shrink-0 pr-1 text-meta text-muted-foreground">
                  {course.assessmentCount} assessment{course.assessmentCount !== 1 ? "s" : ""}
                </span>
              </div>
            ))}
          </div>
          {colorError && (
            <Alert variant="destructive" className="mt-3">
              <CircleAlert aria-hidden />
              <AlertDescription>{colorError}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      {/* Leaving mid-upload or mid-move would lose its state while the write runs */}
      <StepNavigation
        canGoBack={!state.isUploading && !isMoving}
        canGoNext={!state.isUploading && !isMoving}
        nextLabel={state.hasCompletedUpload ? "Continue" : "Skip for now"}
        nextVariant={state.hasCompletedUpload && !isAsking ? "default" : "secondary"}
      />
    </div>
  );
}
