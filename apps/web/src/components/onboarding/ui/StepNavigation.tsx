import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { useOnboarding } from "../../../contexts/OnboardingContext";
import { Button } from "../../ui/button";


interface StepNavigationProps {
  canGoNext?: boolean;
  canGoBack?: boolean;
  nextLabel?: string;
  backLabel?: string;
  showSkip?: boolean;
  skipLabel?: string;
  onNext?: () => void;
  onBack?: () => void;
  onSkip?: () => void;
  isLoading?: boolean;
  /** Secondary when moving on skips the step's point, as on the upload step before an upload. */
  nextVariant?: "default" | "secondary";
}


export function StepNavigation({
  canGoNext = true,
  canGoBack = true,
  nextLabel = "Continue",
  backLabel = "Back",
  showSkip = false,
  skipLabel = "Skip",
  onNext,
  onBack,
  onSkip,
  isLoading = false,
  nextVariant = "default",
}: StepNavigationProps) {
  const { state, nextStep, prevStep } = useOnboarding();


  const handleNext = () => {
    if (onNext) {
      onNext();
    } else {
      nextStep();
    }
  };


  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      prevStep();
    }
  };


  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    } else {
      nextStep();
    }
  };


  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
      <div>
