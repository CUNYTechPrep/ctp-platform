// Open-redirect guard for ?next= and callback URLs. Pure, so it can be tested.
//
// Accepts only a same-origin path: one leading "/", no "//" or "/\" (browsers
// treat both as a protocol-relative URL), no control characters (browsers strip
// tabs and newlines before parsing, so "/\t/evil" becomes "//evil"), and no
// scheme. Anything else falls back to the given path.

const PROBE_ORIGIN = "http://ctp-probe.invalid";
const MAX_LENGTH = 2048;

export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_LENGTH) {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  // Tab, newline, carriage return, other C0 controls, and DEL.
  if (/[\u0000-\u001f\u007f]/.test(value)) {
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
