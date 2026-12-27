// What may go into a log, and what may not (docs/observability.md).
//
// The text of an error can quote what someone typed: Postgres names the email that is
// there twice, and a parser shows the text it couldn't read. So an error is logged as its kind, its
// code and the lines of ours it went through, without its text. The line in our code says the rest.

export type PrivateKind = "email" | "link" | "key" | "long text" | "other text" | "not a text";

/** What a text that was left out looks like, by its shape. */
export function looksLike(text: unknown): PrivateKind {
  if (typeof text !== "string") return "not a text";
  if (/[^\s@]@[^\s@]+\.[^\s@]/.test(text)) return "email";
  if (/\b[a-z][a-z0-9+.-]*:\/\//i.test(text) || /[?&]\w+=/.test(text)) return "link";
  if ((text.match(/[\w+/=-]{21,}/g) ?? []).some((run) => /\d/.test(run))) return "key";
  return text.length > 120 || /\n/.test(text) ? "long text" : "other text";
}

/** An id of a row. It says nothing without the database. */
export const ROW_ID = /^c[a-z0-9]{24}$/;
/** TypeError, or PrismaClientKnownRequestError. A name of a person doesn't end like that. */
const KIND = /^[A-Z][A-Za-z]{0,58}(Error|Exception)$/;
/** P2002 from Prisma, 23505 from Postgres, E_RATE_LIMIT from Cloudflare, ECONNREFUSED and ERR_INVALID_URL from the runtime. */
const CODE = /^(P\d{4}|\d[0-9A-Z]{4}|(E|ERR)_[A-Z_]{3,40}|ECONN(REFUSED|RESET|ABORTED)|ETIMEDOUT|ENOTFOUND|EPIPE)$/;
/** The common mistakes in code. Only this part of the text is kept, without the names in it. */
const HARMLESS = [/^Cannot (?:read|set) properties of (?:undefined|null)/, /is not (?:a function|defined|iterable|a constructor)$/];
/** A line of a stack that's in our own bundle. Anything else that a stack has can be a text that someone typed. */
const FRAME = /^\s+at (?:((?:async )?(?:new )?[\w$.<>#]{1,80}(?: \[as [\w$.]{1,60}\])?) \()?(?:async )?(?:file:\/\/\/[\w~./-]*\/)?((?:ssr\/)?(?:index|_next\/static\/[\w~.-]{1,200})\.js:\d+:\d+)\)?$/;
const MOST_FRAMES = 30;

export type SafeError = {
  kind: string;
  code?: string;
  says?: string;
  /** Where in our own code, one line each. */
  stack: string;
  cause?: string;
  /** What its text looked like, when it's one that never belongs in a log. The text itself is gone. */
  found: PrivateKind | null;
};

/** What a log may have of an error. Its text, and what else hangs on it, stays behind. */
export function withoutText(thrown: unknown, depth = 0): SafeError {
  if (!(thrown instanceof Error)) return { kind: "not an error", stack: "", found: telling(thrown) };
  const kind = KIND.test(String(thrown.name)) ? thrown.name : "Error";
  const { code } = thrown as { code?: unknown };
  const text = String(thrown.message);
  const says = HARMLESS.map((pattern) => pattern.exec(text)?.[0]).find(Boolean);
  const frames = String(thrown.stack ?? "").split("\n").flatMap((line) => {
    const frame = FRAME.exec(line);
    return frame ? [`    at ${frame[1] ?? "a function"} (${frame[2]})`] : [];
  });
  const cause = thrown.cause !== undefined && depth < 2 ? withoutText(thrown.cause, depth + 1) : null;
  return {
    kind,
    ...(typeof code === "string" && CODE.test(code) ? { code } : {}),
    ...(says ? { says } : {}),
    stack: frames.slice(0, MOST_FRAMES).join("\n"),
    ...(cause ? { cause: `${[cause.kind, cause.code].filter(Boolean).join(" ")}${cause.cause ? `, from ${cause.cause}` : ""}` } : {}),
    found: telling(text) ?? cause?.found ?? null,
  };
}

/** Most errors have a text, and it's gone anyway. Only these are worth a log of their own. */
function telling(text: unknown): PrivateKind | null {
  const looks = looksLike(text);
  return looks === "email" || looks === "link" || looks === "key" ? looks : null;
}
