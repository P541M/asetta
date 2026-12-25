import { describe, expect, it } from "vitest";
import { initialOnboardingState, onboardingReducer } from "./onboardingReducer";

describe("onboardingReducer exit dialog", () => {
  it("keeps the dialog open on a failed skip and leaves the page error null", () => {
    const opened = onboardingReducer(initialOnboardingState, { type: "SHOW_EXIT_MODAL" });
    const failed = onboardingReducer(opened, {
      type: "SET_EXIT_ERROR",
      payload: "Failed to skip onboarding. Please try again.",
    });

    expect(failed.showExitModal).toBe(true);
    expect(failed.exitError).toContain("Failed to skip");
    expect(failed.error).toBeNull();
  });

  it("clears the message on a retry and keeps the dialog open", () => {
    const opened = onboardingReducer(initialOnboardingState, { type: "SHOW_EXIT_MODAL" });
    const failed = onboardingReducer(opened, {
      type: "SET_EXIT_ERROR",
      payload: "Failed to skip onboarding. Please try again.",
    });
    const retrying = onboardingReducer(failed, { type: "SET_EXIT_ERROR", payload: null });

    expect(retrying.showExitModal).toBe(true);
    expect(retrying.exitError).toBeNull();
  });

  it("clears the message when the dialog closes", () => {
    const opened = onboardingReducer(initialOnboardingState, { type: "SHOW_EXIT_MODAL" });
    const failed = onboardingReducer(opened, {
      type: "SET_EXIT_ERROR",
      payload: "Failed to skip onboarding. Please try again.",
    });
    const closed = onboardingReducer(failed, { type: "HIDE_EXIT_MODAL" });

    expect(closed.showExitModal).toBe(false);
    expect(closed.exitError).toBeNull();
  });

  it("clears a late failure when the dialog opens again", () => {
    const opened = onboardingReducer(initialOnboardingState, { type: "SHOW_EXIT_MODAL" });
    const closed = onboardingReducer(opened, { type: "HIDE_EXIT_MODAL" });
    const lateFailure = onboardingReducer(closed, {
      type: "SET_EXIT_ERROR",
      payload: "Failed to skip onboarding. Please try again.",
    });
    const reopened = onboardingReducer(lateFailure, { type: "SHOW_EXIT_MODAL" });

    expect(reopened.showExitModal).toBe(true);
    expect(reopened.exitError).toBeNull();
  });

  it("leaves an existing page error untouched when opening and closing the dialog", () => {
    const withPageError = onboardingReducer(initialOnboardingState, {
      type: "SET_ERROR",
      payload: "Failed to save semester.",
    });
    const opened = onboardingReducer(withPageError, { type: "SHOW_EXIT_MODAL" });
    const closed = onboardingReducer(opened, { type: "HIDE_EXIT_MODAL" });

    expect(opened.error).toBe("Failed to save semester.");
    expect(closed.error).toBe("Failed to save semester.");
  });
});

describe("onboardingReducer upload in progress", () => {
  it("starts with no upload running", () => {
    expect(initialOnboardingState.isUploading).toBe(false);
  });

  it("tracks an upload starting and ending", () => {
    const uploading = onboardingReducer(initialOnboardingState, {
      type: "SET_UPLOADING",
      payload: true,
    });
    const done = onboardingReducer(uploading, { type: "SET_UPLOADING", payload: false });

    expect(uploading.isUploading).toBe(true);
    expect(done.isUploading).toBe(false);
  });

  it("does not open the exit dialog while an upload is running", () => {
    const uploading = onboardingReducer(initialOnboardingState, {
      type: "SET_UPLOADING",
      payload: true,
    });
    const asked = onboardingReducer(uploading, { type: "SHOW_EXIT_MODAL" });

    expect(asked.showExitModal).toBe(false);
    expect(asked.exitError).toBeNull();
    expect(asked.isUploading).toBe(true);
  });

  it("opens the exit dialog once the upload ends", () => {
    const uploading = onboardingReducer(initialOnboardingState, {
      type: "SET_UPLOADING",
      payload: true,
    });
    const blocked = onboardingReducer(uploading, { type: "SHOW_EXIT_MODAL" });
    const ended = onboardingReducer(blocked, { type: "SET_UPLOADING", payload: false });
    const opened = onboardingReducer(ended, { type: "SHOW_EXIT_MODAL" });

    expect(opened.showExitModal).toBe(true);
    expect(opened.exitError).toBeNull();
  });
});
