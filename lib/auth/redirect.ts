// Open-redirect guard for ?next= and callback URLs. Pure, so it can be tested.
//
// Accepts only a same-origin path: one leading "/", no "//" or "/\" (browsers
// treat both as a protocol-relative URL), no control characters (browsers strip
// tabs and newlines before parsing, so "/\t/evil" becomes "//evil"), and no
// scheme. Anything else falls back to the given path.

const PROBE_ORIGIN = "http://ctp-probe.invalid";
const MAX_LENGTH = 2048;

/** What's private: their homework, their limits, their badges. */
export const DASHBOARD = "/me";
/** How someone signs in, on the page about themselves. */
export const SIGNING_IN = "/me/profile#signing-in";

/** The page that sends each person on to their own profile. */
export const OWN_PROFILE = "/people/me";

/** Where signing in ends for someone who wasn't on their way to another page. OWN_PROFILE works here too. */
export const AFTER_SIGN_IN: typeof DASHBOARD | typeof OWN_PROFILE = DASHBOARD;

/** Tab, newline, carriage return, other C0 controls, and DEL. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Path to the sign-in page that returns to `next` afterwards (same-origin only). */
export function signInHref(next: string): string {
  return `/sign-in?next=${encodeURIComponent(safeNextPath(next))}`;
}

/** The sign-in page, for someone whose time to type a code was over. */
export const timeOverHref = (next: string): string => `${signInHref(next)}&error=code_time_over`;

/** The page that takes the code after an email link. */
export const codeHref = (next: string): string => `/sign-in/code?next=${encodeURIComponent(safeNextPath(next, AFTER_SIGN_IN))}`;

export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_LENGTH) {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  if (hasControlCharacter(value)) {
    return fallback;
  }
  try {
    const url = new URL(value, PROBE_ORIGIN);
    if (url.origin !== PROBE_ORIGIN) return fallback;
  } catch {
    return fallback;
  }
  return value;
}
