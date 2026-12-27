import dynamic, { type DynamicOptionsLoadingProps } from "next/dynamic";
import { CircleAlert } from "lucide-react";
import { useOnboarding } from "../../contexts/OnboardingContext";
import { Alert, AlertDescription } from "../ui/alert";
import ChunkLoading from "../ui/ChunkLoading";
import { OnboardingLayout } from "./ui/OnboardingLayout";
import { ProgressBar } from "./ui/ProgressBar";
import { SemesterStep } from "./steps/SemesterStep";
import { NotificationsStep } from "./steps/NotificationsStep";
import ConfirmationModal from "../common/ConfirmationModal";

/* The upload step is its own chunk (the upload form and the course color picker), so the page
   loads without it. The page fetches it as soon as someone is signed in, so it is there by the
   time the student reaches it. */
export const loadUploadStep = () => import("./steps/UploadStep").then((step) => step.UploadStep);

const StepLoading = (props: DynamicOptionsLoadingProps) => <ChunkLoading {...props} part="step" />;

const UploadStep = dynamic(loadUploadStep, { ssr: false, loading: StepLoading });

export function OnboardingFlow() {
  const { state, requestExit, cancelExit, confirmExit } = useOnboarding();

  const isSkipping = state.exitStep !== "asking";

  const renderCurrentStep = () => {
    switch (state.currentStep) {
      case 2:
        return <UploadStep />;
      case 3:
        return <NotificationsStep />;
      default:
        return <SemesterStep />;
    }
  };

  return (
    <>
      <OnboardingLayout
        onSkip={requestExit}
        showSkip={state.currentStep < state.totalSteps}
        skipDisabled={state.isUploading}
      >
        <div className="w-full max-w-2xl mx-auto">
          <div className="mb-8">
            <ProgressBar currentStep={state.currentStep} totalSteps={state.totalSteps} />
          </div>

          {state.error && (
            <Alert variant="destructive" className="mb-6">
              <CircleAlert aria-hidden />
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}

          {/* Step content fades on step CHANGE (feedback for Continue/Back), keyed per step */}
          <div key={state.currentStep} className="motion-safe:animate-fade-in">
            {renderCurrentStep()}
          </div>
        </div>
      </OnboardingLayout>

      <ConfirmationModal
        isOpen={state.showExitModal}
        onClose={cancelExit}
        onConfirm={confirmExit}
        title="Skip onboarding?"
        message={
          <>
            <p>You can add a semester, upload outlines and turn on reminders later.</p>
            <p role="status" className="sr-only">
              {isSkipping ? "Skipping setup..." : ""}
            </p>
            {state.exitError && (
              <p role="alert" className="mt-3 text-destructive">
                {state.exitError}
              </p>
            )}
          </>
        }
        confirmText="Skip"
        isConfirming={isSkipping}
        confirmingText="Skipping..."
        cancelText="Continue setup"
      />
    </>
  );
}
