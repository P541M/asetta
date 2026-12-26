import type { User } from "firebase/auth";

/**
 * The client side of the private calendar subscription link (`pages/api/calendar/link.ts`).
 */

export type CalendarLinkMethod = "GET" | "POST" | "PUT" | "DELETE";
export type CalendarLinkResponse = { url: string | null } | "failed";

/** Calls `/api/calendar/link` with a fresh ID token, returning the current link or "failed". */
export async function requestCalendarLink(
  user: User,
  method: CalendarLinkMethod,
): Promise<CalendarLinkResponse> {
  try {
    const token = await user.getIdToken();
    const response = await fetch("/api/calendar/link", {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return "failed";
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("url" in body)) return "failed";
    const { url } = body as { url: unknown };
    if (url !== null && typeof url !== "string") return "failed";
    return { url };
  } catch {
    return "failed";
  }
}
