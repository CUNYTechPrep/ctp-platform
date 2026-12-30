// Sign-in error codes and the fixed copy shown for each on the sign-in page.
// The page maps the `error` query parameter through this table and never shows
// the raw parameter (or error_description), because either could be crafted.

import type { MailFailure } from "../email";
import { REFUSAL_MESSAGES, type RefusalReason } from "./policy";

export const RATE_LIMIT_MESSAGE = "Too many sign-in links were requested. Wait 15 minutes, then try again.";

/** The limit could not be counted. They did nothing wrong, so it does not say that they did. */
export const SIGN_IN_BUSY_MESSAGE = "A lot of people are signing in right now. Wait a few seconds, then try again.";

/** Turnstile said no, or didn't answer. */
export const HUMAN_CHECK_MESSAGE = "We couldn't check that you're a person. Try again, or ask CTP staff for help.";

/** The codes that Better Auth's captcha plugin answers with. */
export const isHumanCheckCode = (code: unknown) => code === "VERIFICATION_FAILED" || code === "MISSING_RESPONSE" || code === "UNKNOWN_ERROR";

export const EMAIL_DAILY_LIMIT_MESSAGE =
  "We have sent as many sign-in emails as we can today. Ask CTP staff for help, or try again tomorrow.";
export const EMAIL_BUSY_MESSAGE = "A lot of sign-in emails are going out right now. Wait a minute, then try again.";
export const EMAIL_UNDELIVERABLE_MESSAGE = "We could not send email to that address. Check it, or use a different address.";
export const EMAIL_UNAVAILABLE_MESSAGE =
  "We could not send your sign-in email just now. Try again in a few minutes, or ask CTP staff for help.";

export type EmailRefusal = {
  code: "email_daily_limit" | "email_busy" | "email_undeliverable" | "email_unavailable";
  message: string;
  status: "TOO_MANY_REQUESTS" | "BAD_REQUEST" | "SERVICE_UNAVAILABLE";
};

/**
 * What the sign-in page shows when the magic-link email could not be sent.
 * Configuration and service problems share one message: the person asking for
 * a link cannot fix them, and the server log has the detail.
 */
export function emailFailureRefusal(failure: MailFailure): EmailRefusal {
  switch (failure) {
    case "daily_limit":
      return { code: "email_daily_limit", message: EMAIL_DAILY_LIMIT_MESSAGE, status: "SERVICE_UNAVAILABLE" };
    case "busy":
      return { code: "email_busy", message: EMAIL_BUSY_MESSAGE, status: "TOO_MANY_REQUESTS" };
    case "undeliverable":
      return { code: "email_undeliverable", message: EMAIL_UNDELIVERABLE_MESSAGE, status: "BAD_REQUEST" };
    case "not_configured":
    case "unavailable":
    case "failed":
      return { code: "email_unavailable", message: EMAIL_UNAVAILABLE_MESSAGE, status: "SERVICE_UNAVAILABLE" };
  }
}

const OTHER_MESSAGES: Record<string, string> = {
  rate_limited: RATE_LIMIT_MESSAGE,
  sign_in_busy: SIGN_IN_BUSY_MESSAGE,
  INVALID_TOKEN: "This sign-in link was already used or is too old. Ask for a new one below.",
  invitation_ended:
    "That invitation link has ended or was already used. If you have an account, sign in below. If not, ask CTP staff for a new invitation.",
  code_time_over: "You ran out of time to type your code. Ask for a new link below.",
  token_expired: "This sign-in link is too old. Ask for a new one below.",
};

/** Copy for an `error` query value, or null when the code is unknown (the page then shows a generic message). */
export function signInErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  if (Object.hasOwn(REFUSAL_MESSAGES, code)) {
    return REFUSAL_MESSAGES[code as RefusalReason];
  }
  if (Object.hasOwn(OTHER_MESSAGES, code)) {
    return OTHER_MESSAGES[code] ?? null;
  }
  return "Sign-in did not complete. Try again, or ask CTP staff for help.";
}
