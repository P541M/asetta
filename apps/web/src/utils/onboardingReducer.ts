import type {
  OnboardingResume,
  OnboardingSemesterData,
  OnboardingState,
  OnboardingUserData,
} from "../types/onboarding";
import type { ExtractionResult } from "../types/upload";
import { userDocErrorKind } from "./userDoc";

export const initialOnboardingState: OnboardingState = {
  currentStep: 1,
  totalSteps: 3,
  // Only what the student changes here; the provider lays it over the user doc's choices
  userData: {},
  semesterData: { name: "" },
  isLoading: false,
  error: null,
  exitError: null,
  exitStep: "asking",
  hasCompletedUpload: false,
  isUploading: false,
  extractionResults: null,
  savedCourses: [],
  showExitModal: false,
};

/** Where onboarding starts: the first step, or the upload step when its semester is already made. */
export function onboardingStateFrom(resume: OnboardingResume | null): OnboardingState {
  if (!resume) return initialOnboardingState;
  return {
    ...initialOnboardingState,
    currentStep: 2,
    createdSemesterId: resume.semesterId,
    semesterData: { name: resume.semesterName, savedName: resume.semesterName },
    hasCompletedUpload: resume.courses.length > 0,
    savedCourses: resume.courses,
  };
}

type OnboardingAction =
  | { type: "NEXT_STEP" }
  | { type: "PREV_STEP" }
  | { type: "UPDATE_USER_DATA"; payload: Partial<OnboardingUserData> }
  | { type: "UPDATE_SEMESTER_DATA"; payload: Partial<OnboardingSemesterData> }
  | { type: "SET_CREATED_SEMESTER_ID"; payload: string }
  | { type: "SET_LOADING"; payload: boolean }
  | { type: "SET_ERROR"; payload: string | null }
  | { type: "SET_EXIT_ERROR"; payload: string | null }
  | { type: "SET_UPLOAD_COMPLETE"; payload: ExtractionResult }
  | { type: "ANSWER_MOVES"; payload: { asked: ExtractionResult; answered: ExtractionResult } }
  | { type: "SET_UPLOADING"; payload: boolean }
  | { type: "START_SKIP" }
  | { type: "SKIP_SAVED" }
  | { type: "SHOW_EXIT_MODAL" }
  | { type: "HIDE_EXIT_MODAL" };

export function onboardingReducer(
  state: OnboardingState,
  action: OnboardingAction,
): OnboardingState {
  switch (action.type) {
    case "NEXT_STEP":
      return {
        ...state,
        currentStep: Math.min(state.currentStep + 1, state.totalSteps),
      };
    case "PREV_STEP":
      return {
        ...state,
        currentStep: Math.max(state.currentStep - 1, 1),
      };
    case "UPDATE_USER_DATA":
      return {
        ...state,
        userData: { ...state.userData, ...action.payload },
      };
    case "UPDATE_SEMESTER_DATA":
      return {
        ...state,
        semesterData: { ...state.semesterData, ...action.payload },
      };
    case "SET_CREATED_SEMESTER_ID":
      return {
        ...state,
        createdSemesterId: action.payload,
      };
    case "SET_LOADING":
      return {
        ...state,
        isLoading: action.payload,
      };
    case "SET_ERROR":
      return {
        ...state,
        error: action.payload,
      };
    case "SET_EXIT_ERROR":
      return {
        ...state,
        exitError: action.payload,
        exitStep: "asking",
      };
    case "START_SKIP":
      return {
        ...state,
        exitStep: "skipping",
        exitError: null,
      };
    case "SKIP_SAVED":
      if (state.exitStep !== "skipping") return state;
      return {
        ...state,
        exitStep: "skipped",
      };
    case "SET_UPLOAD_COMPLETE":
      return {
        ...state,
        hasCompletedUpload: true,
        extractionResults: action.payload,
      };
    case "ANSWER_MOVES":
      if (state.extractionResults !== action.payload.asked) return state;
      return {
        ...state,
        extractionResults: action.payload.answered,
      };
    case "SET_UPLOADING":
      return {
        ...state,
        isUploading: action.payload,
      };
    case "SHOW_EXIT_MODAL":
      // A running upload could land after the student has left, so the exit waits for it
      if (state.isUploading) return state;
      return {
        ...state,
        showExitModal: true,
        exitError: null,
        exitStep: "asking",
      };
    case "HIDE_EXIT_MODAL":
      return {
        ...state,
        showExitModal: false,
        exitError: null,
        exitStep: "asking",
      };
    default:
      return state;
  }
}

/** What the exit dialog says when the skip didn't go through. */
export function skipErrorText(error: unknown): string {
  return userDocErrorKind(error) === "offline"
    ? "Couldn't skip setup. Check your internet connection, then try again."
    : "Failed to skip onboarding. Please try again.";
}
