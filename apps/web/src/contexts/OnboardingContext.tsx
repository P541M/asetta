import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
  useEffect,
  useRef,
} from "react";
import { useRouter } from "next/router";
import { useAuth } from "./AuthContext";
import { finishOnboarding, skipOnboarding } from "../hooks/userDocWrites";
import { formWithEdits } from "../utils/formEdits";
import { notificationEmailStatus } from "../utils/notificationEmail";
import { onboardingReducer, onboardingStateFrom, skipErrorText } from "../utils/onboardingReducer";
import { requestConfirmLink } from "../lib/notificationEmailClient";
import {
  OnboardingContextType,
  OnboardingResume,
  OnboardingUserData,
  OnboardingSemesterData,
} from "../types/onboarding";
import { ExtractionResult } from "../types/upload";

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

export function OnboardingProvider({
  children,
  resume,
}: {
  children: React.ReactNode;
  resume: OnboardingResume | null;
}) {
  const { user, verifiedEmail, onboardingChoices, onboardingStatus } = useAuth();
  // Read once, at mount. A finished account that opens this page starts over, or naming a new
  // semester would rename the one it uses
  const [state, dispatch] = useReducer(
    onboardingReducer,
    onboardingStatus?.needsOnboarding ? resume : null,
    onboardingStateFrom,
  );
  const router = useRouter();

  // The form starts from the choices on the user doc, which useAuth reads live, with the
  // student's changes on top
  const userData = useMemo(
    () => formWithEdits(onboardingChoices, state.userData),
    [onboardingChoices, state.userData],
  );

  const nextStep = useCallback(() => {
    dispatch({ type: "NEXT_STEP" });
  }, []);

  const prevStep = useCallback(() => {
    dispatch({ type: "PREV_STEP" });
  }, []);

  const updateUserData = useCallback((data: Partial<OnboardingUserData>) => {
    dispatch({ type: "UPDATE_USER_DATA", payload: data });
  }, []);

  const updateSemesterData = useCallback((data: Partial<OnboardingSemesterData>) => {
    dispatch({ type: "UPDATE_SEMESTER_DATA", payload: data });
  }, []);

  const setCreatedSemesterId = useCallback((id: string) => {
    dispatch({ type: "SET_CREATED_SEMESTER_ID", payload: id });
  }, []);

  const setLoading = useCallback((loading: boolean) => {
    dispatch({ type: "SET_LOADING", payload: loading });
  }, []);

  const setError = useCallback((error: string | null) => {
    dispatch({ type: "SET_ERROR", payload: error });
  }, []);

  const setUploadComplete = useCallback((results: ExtractionResult) => {
    dispatch({ type: "SET_UPLOAD_COMPLETE", payload: results });
  }, []);

  const answerMoves = useCallback((asked: ExtractionResult, answered: ExtractionResult) => {
    dispatch({ type: "ANSWER_MOVES", payload: { asked, answered } });
  }, []);

  const setUploading = useCallback((uploading: boolean) => {
    dispatch({ type: "SET_UPLOADING", payload: uploading });
  }, []);

  const requestExit = useCallback(() => {
    dispatch({ type: "SHOW_EXIT_MODAL" });
  }, []);

  const skipAttempt = useRef<AbortController | null>(null);

  const cancelExit = useCallback(() => {
    skipAttempt.current?.abort();
    skipAttempt.current = null;
    dispatch({ type: "HIDE_EXIT_MODAL" });
  }, []);

  const confirmExit = useCallback(async () => {
    // A ref, because a second press can come before the first one has rendered
    if (!user || skipAttempt.current) return;
    const attempt = new AbortController();
    skipAttempt.current = attempt;
    dispatch({ type: "START_SKIP" });

    try {
      await skipOnboarding(user, attempt.signal);
      if (!attempt.signal.aborted) dispatch({ type: "SKIP_SAVED" });
    } catch (error) {
      if (attempt.signal.aborted) return;
      skipAttempt.current = null;
      console.error("Error skipping onboarding:", error);
      dispatch({ type: "SET_EXIT_ERROR", payload: skipErrorText(error) });
    }
  }, [user]);

  // The dashboard sends back an account whose live doc still needs onboarding
  const canLeave = state.exitStep === "skipped" && onboardingStatus?.needsOnboarding === false;
  useEffect(() => {
    if (!canLeave) return;
    cancelExit();
    router.replace("/dashboard");
  }, [canLeave, cancelExit, router]);

  const completeOnboarding = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);

      await finishOnboarding(user.uid, userData);

      // Another address gets reminders once confirmed through its link. Not awaited:
      // finishing shouldn't wait on the mail server, and Settings can send the link again.
      const unconfirmed =
        notificationEmailStatus({
          email: userData.email,
          verifiedEmail,
          accountEmail: user.email,
        }) === "unconfirmed";
      if (userData.emailNotifications && unconfirmed) void requestConfirmLink(user);

      router.replace("/dashboard");
    } catch (error) {
      console.error("Error completing onboarding:", error);
      setError("Failed to complete onboarding. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [user, verifiedEmail, userData, router, setLoading, setError]);

  const value: OnboardingContextType = {
    state: { ...state, userData },
    nextStep,
    prevStep,
    updateUserData,
    updateSemesterData,
    setCreatedSemesterId,
    setLoading,
    setError,
    setUploadComplete,
    answerMoves,
    setUploading,
    completeOnboarding,
    requestExit,
    cancelExit,
    confirmExit,
  };

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (context === undefined) {
    throw new Error("useOnboarding must be used within an OnboardingProvider");
  }
  return context;
}
