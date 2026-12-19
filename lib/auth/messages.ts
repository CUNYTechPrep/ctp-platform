// Sign-in error codes and the fixed copy shown for each on the sign-in page.
// The page maps the `error` query parameter through this table and never shows
// the raw parameter (or error_description), because either could be crafted.

import { REFUSAL_MESSAGES, type RefusalReason } from "./policy";

export const RATE_LIMIT_MESSAGE = "Too many sign-in links were requested. Wait 15 minutes, then try again.";

const OTHER_MESSAGES: Record<string, string> = {
  rate_limited: RATE_LIMIT_MESSAGE,
  INVALID_TOKEN: "This sign-in link is invalid or has already been used. Request a new one.",
  token_expired: "This sign-in link has expired. Request a new one.",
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
