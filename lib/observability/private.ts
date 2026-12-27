// What may go into a log, and what may not (docs/observability.md).
//
// The text of an error can quote what someone typed: Postgres names the email that is
// there twice, and a parser shows the text it couldn't read. So an error is logged as its kind, its
// code and the line it came from, without its text. The line in our code says the rest.

export type PrivateKind = "email" | "link" | "key" | "long text";

/** What a text looks like that shouldn't be in a log, or null. By its shape, so it's a second guard and not the first. */
export function looksLike(text: string): PrivateKind | null {
  if (/[^\s@]@[^\s@]+\.[^\s@]/.test(text)) return "email";
  if (/\b[a-z][a-z0-9+.-]*:\/\//i.test(text) || /[?&]\w+=/.test(text)) return "link";
  if ((text.match(/[\w+/=-]{21,}/g) ?? []).some((run) => /\d/.test(run))) return "key";
  return text.length > 120 || /\n/.test(text) ? "long text" : null;
}

const HARMLESS = [/^Cannot (read|set) properties of (undefined|null)/, /^[\w$.]{1,60} is not (a function|defined|iterable|a constructor)$/];
const FRAME = /^\s+at .{1,300}:\d+:\d+\)?$/;

export type SafeError = { error: Error; /** What its text looked like. The text itself is gone. */ found: PrivateKind | null };

/** The same error without its text, and without anything else that hangs on it. */
export function withoutText(thrown: unknown, before: string, depth = 0): SafeError {
  if (!(thrown instanceof Error)) return { error: new Error(`${before}something that isn't an error was thrown`), found: typeof thrown === "string" ? looksLike(thrown) : null };
  const harmless = HARMLESS.map((pattern) => pattern.exec(thrown.message)?.[0]).find(Boolean);
  const { code } = thrown as { code?: unknown };
  const error = new Error(`${before}${harmless ?? "its text is left out"}${typeof code === "string" && CODE.test(code) ? ` (${code})` : ""}`);
  error.name = KIND.test(thrown.name) ? thrown.name : "Error";
  const stack = thrown.stack ?? "";
  const textEnds = thrown.message ? stack.indexOf(thrown.message) + thrown.message.length : 0;
  const frames = stack.slice(textEnds).split("\n").filter((line) => FRAME.test(line));
  error.stack = [`${error.name}: ${error.message}`, ...frames].join("\n");
  const cause = thrown.cause !== undefined && depth < 2 ? withoutText(thrown.cause, "", depth + 1) : null;
  if (cause) error.cause = cause.error;
  const own = looksLike(thrown.message);
  // A long text by itself is common, and it's gone anyway.
  return { error, found: (own === "long text" ? null : own) ?? cause?.found ?? null };
}

export const CODE = /^[A-Z][A-Z0-9_]{1,39}$/;
export const KIND = /^[A-Z][A-Za-z]{1,59}$/;
/** An id of a row. It says nothing without the database. */
export const ROW_ID = /^c[a-z0-9]{24}$/;
