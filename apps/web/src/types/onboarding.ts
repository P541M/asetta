import { ExtractionResult } from "./upload";

type CourseBreakdown = NonNullable<ExtractionResult["courseBreakdown"]>;

/** What onboarding goes on with after a reload: the semester already made and what is in it. */
export interface OnboardingResume {
  semesterId: string;
  semesterName: string;
  courses: CourseBreakdown;
}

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
  /** "skipped" once the server has the skip, until the live user doc shows it and the page leaves. */
  exitStep: "asking" | "skipping" | "skipped";
  hasCompletedUpload: boolean;
  /** An upload is still being read, so leaving onboarding has to wait for it. */
  isUploading: boolean;
  extractionResults: ExtractionResult | null;
  /** The courses already in the semester when onboarding resumed. An upload's own result replaces them. */
  savedCourses: CourseBreakdown;
  showExitModal: boolean;
}

export interface OnboardingContextType {
  state: OnboardingState;
  nextStep: () => void;
  prevStep: () => void;
  updateUserData: (data: Partial<OnboardingUserData>) => void;
  updateSemesterData: (data: Partial<OnboardingSemesterData>) => void;
  setCreatedSemesterId: (id: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setUploadComplete: (results: ExtractionResult) => void;
  answerMoves: (asked: ExtractionResult, answered: ExtractionResult) => void;
  setUploading: (uploading: boolean) => void;
  completeOnboarding: () => Promise<void>;
  requestExit: () => void;
  cancelExit: () => void;
  confirmExit: () => Promise<void>;
}
