import { describe, expect, it } from "vitest";
import {
  initialOnboardingState,
  onboardingReducer,
  onboardingStateFrom,
  skipErrorText,
} from "./onboardingReducer";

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

describe("onboardingReducer skip in progress", () => {
  const opened = onboardingReducer(initialOnboardingState, { type: "SHOW_EXIT_MODAL" });
  const skipping = onboardingReducer(opened, { type: "START_SKIP" });

  it("starts out asking", () => {
    expect(initialOnboardingState.exitStep).toBe("asking");
  });

  it("clears the message and keeps the dialog open while skipping", () => {
    const failed = onboardingReducer(opened, { type: "SET_EXIT_ERROR", payload: "No answer." });
    const retrying = onboardingReducer(failed, { type: "START_SKIP" });

    expect(retrying.exitStep).toBe("skipping");
    expect(retrying.exitError).toBeNull();
    expect(retrying.showExitModal).toBe(true);
  });

  it("leaves the page behind the dialog usable", () => {
    expect(skipping.isLoading).toBe(false);
  });

  it("asks again with the message when the skip fails", () => {
    const failed = onboardingReducer(skipping, { type: "SET_EXIT_ERROR", payload: "No answer." });

    expect(failed.exitStep).toBe("asking");
    expect(failed.exitError).toBe("No answer.");
  });

  it("notes that the server has the skip", () => {
    expect(onboardingReducer(skipping, { type: "SKIP_SAVED" }).exitStep).toBe("skipped");
  });

  it("ignores a success that lands after the dialog closed", () => {
    const closed = onboardingReducer(skipping, { type: "HIDE_EXIT_MODAL" });

    expect(onboardingReducer(closed, { type: "SKIP_SAVED" })).toBe(closed);
  });

  it("goes back to asking when the dialog closes or opens again", () => {
    expect(onboardingReducer(skipping, { type: "HIDE_EXIT_MODAL" }).exitStep).toBe("asking");
    expect(onboardingReducer(skipping, { type: "SHOW_EXIT_MODAL" }).exitStep).toBe("asking");
  });
});

describe("skipErrorText", () => {
  it.each(["unavailable", "auth/network-request-failed"])(
    "points at the connection for %s",
    (code) => {
      expect(skipErrorText({ code })).toContain("Check your connection");
    },
  );

  it("says the skip failed when the server refuses it", () => {
    const text = skipErrorText({ code: "permission-denied" });
    expect(text).toContain("Couldn't skip");
    expect(text).not.toContain("connection");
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

describe("onboardingStateFrom", () => {
  it("returns initialOnboardingState when there is nothing to resume", () => {
    const state = onboardingStateFrom(null);

    expect(state).toBe(initialOnboardingState);
    expect(state.currentStep).toBe(1);
    expect(state.createdSemesterId).toBeUndefined();
  });

  it("opens on the upload step with the semester when no courses are saved yet", () => {
    const state = onboardingStateFrom({
      semesterId: "fall",
      semesterName: "Fall 2026",
      courses: [],
    });

    expect(state.currentStep).toBe(2);
    expect(state.createdSemesterId).toBe("fall");
    expect(state.semesterData).toEqual({ name: "Fall 2026", savedName: "Fall 2026" });
    expect(state.hasCompletedUpload).toBe(false);
    expect(state.savedCourses).toEqual([]);
    expect(state.extractionResults).toBeNull();
  });

  it("marks upload complete and carries saved courses when courses already exist", () => {
    const courses = [
      { courseName: "CIS 3760", assessmentCount: 4 },
      { courseName: "MATH 2050", assessmentCount: 2 },
    ];
    const state = onboardingStateFrom({
      semesterId: "fall",
      semesterName: "Fall 2026",
      courses,
    });

    expect(state.hasCompletedUpload).toBe(true);
    expect(state.savedCourses).toEqual(courses);
    expect(state.extractionResults).toBeNull();
  });

  it("goes back to step 1 while keeping the semester ID and both names", () => {
    const resumed = onboardingStateFrom({
      semesterId: "fall",
      semesterName: "Fall 2026",
      courses: [],
    });
    const back = onboardingReducer(resumed, { type: "PREV_STEP" });

    expect(back.currentStep).toBe(1);
    expect(back.createdSemesterId).toBe("fall");
    expect(back.semesterData).toEqual({ name: "Fall 2026", savedName: "Fall 2026" });
  });

  it("opens the exit dialog from a resumed state unless an upload is running", () => {
    const resumed = onboardingStateFrom({
      semesterId: "fall",
      semesterName: "Fall 2026",
      courses: [],
    });
    const opened = onboardingReducer(resumed, { type: "SHOW_EXIT_MODAL" });
    expect(opened.showExitModal).toBe(true);

    const uploading = onboardingReducer(resumed, { type: "SET_UPLOADING", payload: true });
    const blocked = onboardingReducer(uploading, { type: "SHOW_EXIT_MODAL" });
    expect(blocked.showExitModal).toBe(false);
  });
});

describe("onboardingReducer ANSWER_MOVES", () => {
  it("replaces the result an answer is about, and ignores a late answer to an older one", () => {
    const first = { processedFiles: 1, totalAssessments: 1, alreadyThere: 0 };
    const answered = { ...first, movesAnswer: "kept" as const };
    const second = { processedFiles: 1, totalAssessments: 2, alreadyThere: 0 };

    const withFirst = onboardingReducer(initialOnboardingState, {
      type: "SET_UPLOAD_COMPLETE",
      payload: first,
    });
    const updated = onboardingReducer(withFirst, {
      type: "ANSWER_MOVES",
      payload: { asked: first, answered },
    });
    expect(updated.extractionResults).toBe(answered);

    const withSecond = onboardingReducer(withFirst, {
      type: "SET_UPLOAD_COMPLETE",
      payload: second,
    });
    const ignored = onboardingReducer(withSecond, {
      type: "ANSWER_MOVES",
      payload: { asked: first, answered },
    });
    expect(ignored).toBe(withSecond);
    expect(ignored.extractionResults).toBe(second);
  });
});
