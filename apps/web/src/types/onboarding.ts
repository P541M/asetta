import { ExtractionResult } from "./upload";

export interface OnboardingUserData {
  hasConsentedToNotifications?: boolean;
  emailNotifications?: boolean;
  notificationDaysBefore?: number;
  email?: string;
}

export interface OnboardingSemesterData {
  /** What is in the field, saved or not. */
  name: string;
  /** The created semester's name as last saved. */
  savedName?: string;
}

export interface OnboardingState {
  currentStep: number;
  totalSteps: number;
  userData: OnboardingUserData;
  semesterData: OnboardingSemesterData;
  createdSemesterId?: string;
  isLoading: boolean;
  error: string | null;
  /** Why the last skip failed. Shown in the exit dialog, never on the page behind it. */
  exitError: string | null;
  hasCompletedUpload: boolean;
  extractionResults: ExtractionResult | null;
  showExitModal: boolean;
}

export interface OnboardingContextType {
  state: OnboardingState;
  nextStep: () => void;
  prevStep: () => void;
  setStep: (step: number) => void;
  updateUserData: (data: Partial<OnboardingUserData>) => void;
  updateSemesterData: (data: Partial<OnboardingSemesterData>) => void;
  setCreatedSemesterId: (id: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setUploadComplete: (results: ExtractionResult) => void;
  completeOnboarding: () => Promise<void>;
  requestExit: () => void;
  cancelExit: () => void;
  confirmExit: () => Promise<void>;
}
