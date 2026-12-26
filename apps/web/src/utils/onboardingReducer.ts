import type {
  OnboardingSemesterData,
  OnboardingState,
  OnboardingUserData,
} from "../types/onboarding";
import type { ExtractionResult } from "../types/upload";

export const initialOnboardingState: OnboardingState = {
  currentStep: 1,
  totalSteps: 3,
  // Only what the student changes here; the provider lays it over the user doc's choices
  userData: {},
  semesterData: { name: "" },
  isLoading: false,
  error: null,
  exitError: null,
  hasCompletedUpload: false,
  isUploading: false,
  extractionResults: null,
  showExitModal: false,
};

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
  | { type: "SET_UPLOADING"; payload: boolean }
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
      };
    case "SET_UPLOAD_COMPLETE":
      return {
        ...state,
        hasCompletedUpload: true,
        extractionResults: action.payload,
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
      };
    case "HIDE_EXIT_MODAL":
      return {
        ...state,
        showExitModal: false,
        exitError: null,
      };
    default:
      return state;
  }
}
