import type { User } from "firebase/auth";
import type { CourseUpdateAnswer } from "../types/courseUpdate";
import { getTodayDateString } from "../utils/dateUtils";
import {
  failedUpload,
  parseUploadResponse,
  pdfSelection,
  uploadStop,
  type UploadStop,
} from "./uploadClient";

export const NOT_SENT = "That didn't go through. Check your connection and try again.";
export const COURSE_GONE = "This course isn't there anymore. Close this and open it again.";

export type CourseUpdateOutcome = { status: "success"; answer: CourseUpdateAnswer } | UploadStop;

/** Sends one outline or one message to /api/course-update. Never rejects. */
export async function requestCourseUpdate(
  user: User,
  {
    semesterId,
    courseName,
    source,
  }: { semesterId: string; courseName: string; source: File | string },
  signal: AbortSignal,
): Promise<CourseUpdateOutcome> {
  try {
    const token = await user.getIdToken();
    const formData = new FormData();
    formData.append("semesterId", semesterId);
    formData.append("courseName", courseName);
    formData.append("localDate", getTodayDateString());
    formData.append(typeof source === "string" ? "text" : "files", source);
    const response = await parseUploadResponse<CourseUpdateAnswer>(
      await fetch("/api/course-update", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal,
      }),
    );
    const { ok, payload } = response;
    // The platform answered: its stock messages are about several files
    if (!payload) return failedUpload(NOT_SENT);
    if (ok && payload.data) return { status: "success", answer: payload.data };
    if (payload.error === "Course not found" || payload.error === "Semester not found") {
      return failedUpload(COURSE_GONE);
    }
    return uploadStop(response, new Date());
  } catch {
    return failedUpload(NOT_SENT);
  }
}

/** `pdfSelection`, for a box that takes one outline. */
export function outlineSelection<T extends { name: string; size: number; type: string }>(
  picked: T[],
): { file: T } | { error: string } | null {
  if (picked.length > 1) return { error: "Choose one PDF: the new outline for this course." };
  const selection = pdfSelection(picked);
  if (!selection) return null;
  return "error" in selection ? { error: selection.error } : { file: selection.files[0] };
}
