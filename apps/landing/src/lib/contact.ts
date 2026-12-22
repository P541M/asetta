import { CONTACT_EMAIL } from "@/lib/site";

// Contract, length limits and failure sentences for the contact form, shared by the contact
// page and the /api/contact route so the two sides cannot drift apart.
export interface ContactFormPayload {
  name: string;
  email: string;
  message: string;
  /** The honeypot: hidden from people, so only a bot fills it. Always empty from the page. */
  website: string;
}

/** Longest value each field takes, counted with `.length`. The page checks before sending, the route again. */
export const CONTACT_LIMITS = { name: 200, email: 320, message: 5000 } as const;

export const CONNECTION_FAILED_MESSAGE = `We couldn't send your message. Check your connection and try again, or email us at ${CONTACT_EMAIL}.`;
export const SEND_FAILED_MESSAGE = `Something went wrong on our side, so your message wasn't sent. Try again in a few minutes, or email us at ${CONTACT_EMAIL}.`;
