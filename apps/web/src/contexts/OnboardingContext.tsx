import React, { createContext, useContext, useReducer, useCallback, useMemo } from "react";
import { useRouter } from "next/router";
import { useAuth } from "./AuthContext";
import { finishOnboarding, skipOnboarding } from "../hooks/userDocWrites";
import { formWithEdits } from "../utils/formEdits";
import { notificationEmailStatus } from "../utils/notificationEmail";
import { initialOnboardingState, onboardingReducer } from "../utils/onboardingReducer";
import { requestConfirmLink } from "../lib/notificationEmailClient";
import {
  OnboardingContextType,
  OnboardingUserData,
  OnboardingSemesterData,
} from "../types/onboarding";
import { ExtractionResult } from "../types/upload";

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

export function OnboardingProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(onboardingReducer, initialOnboardingState);
  const { user, verifiedEmail, onboardingChoices } = useAuth();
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

  const setUploading = useCallback((uploading: boolean) => {
    dispatch({ type: "SET_UPLOADING", payload: uploading });
  }, []);

  const requestExit = useCallback(() => {
    dispatch({ type: "SHOW_EXIT_MODAL" });
  }, []);

  const cancelExit = useCallback(() => {
    dispatch({ type: "HIDE_EXIT_MODAL" });
  }, []);

  const confirmExit = useCallback(async () => {
    if (!user) return;

    try {
      setLoading(true);
      dispatch({ type: "SET_EXIT_ERROR", payload: null });

      await skipOnboarding(user.uid);

      dispatch({ type: "HIDE_EXIT_MODAL" });
      router.replace("/dashboard");
    } catch (error) {
      console.error("Error skipping onboarding:", error);
      dispatch({
        type: "SET_EXIT_ERROR",
        payload: "Failed to skip onboarding. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [user, router, setLoading]);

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
