// The one way to log a problem on the server (docs/observability.md).
//
//   logError("classroom router: no backends", { status: response.status });
//   logError("the weekly import stopped", { auditEntry: rowId(entry.id) }, error);
//
// It takes fixed words, numbers, yes or no, and our own ids. A plain string doesn't
// compile, so what someone typed can't be passed. When something private comes through all the
// same, it's left out, and a log of its own says where, and never what.

import { CODE, KIND, looksLike, ROW_ID, withoutText, type PrivateKind } from "./private";

/** Every field that a log can have. A new one is added here, so its name is never something that came in. */
export const LOG_FIELDS = ["action", "auditEntries", "auditEntry", "code", "count", "error", "event", "failure", "library", "method", "reason", "route", "routeType", "status"] as const;
type LogField = (typeof LOG_FIELDS)[number];

declare const checked: unique symbol;
/** A text that rowId(), errorKind(), errorCode() or routeName() looked at. */
export type CheckedText = string & { readonly [checked]: true };
type Value = string | number | boolean | null | undefined | CheckedText[];
/** Only a text that's written out in the code. `string` and a template with something filled in become never. */
// oxlint-disable-next-line typescript/no-empty-object-type -- `{}` is what tells a written text from any text
type Fixed<T> = T extends CheckedText | CheckedText[] ? T : T extends string ? ({} extends Record<T, 1> ? never : T) : T;

const pass = (text: unknown, pattern: RegExp) => (typeof text === "string" && pattern.test(text) ? (text as CheckedText) : null);
/** The id of a row of ours, or null for anything else. */
export const rowId = (id: unknown) => pass(id, ROW_ID);
/** TypeError, or PrismaClientKnownRequestError. */
export const errorKind = (error: unknown) => (error instanceof Error ? pass(error.name, KIND) : null);
/** P2002, or E_RECIPIENT_NOT_ALLOWED. */
export const errorCode = (error: unknown) => pass((error as { code?: unknown } | null | undefined)?.code, CODE);
/** The pattern of a page, like /people/[id], when it's one of `known`. */
export const routeName = (route: unknown, known: readonly string[]) => (known.includes(route as string) ? (route as CheckedText) : null);

const output = { write: (...args: unknown[]) => console.error(...args), guarded: false };

/** Says that something private came by, with where and what kind. All three are our own words. */
function reportPrivate(where: string, field: string, looks: PrivateKind | "a field we don't have") {
  output.write({ message: "log: something private was left out", where, field, looks });
}

/** What the types don't let through can still come from code without them. */
function safeFields(where: string, fields: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (!(LOG_FIELDS as readonly string[]).includes(name)) {
      reportPrivate(where, "not on the list", "a field we don't have");
      continue;
    }
    const texts = (Array.isArray(value) ? value : [value]).filter((each) => each !== null && typeof each !== "number" && typeof each !== "boolean");
    const looks = texts.map((each) => (typeof each !== "string" ? "long text" : ROW_ID.test(each) ? null : looksLike(each))).find(Boolean);
    if (looks) reportPrivate(where, name, looks);
    else safe[name] = value;
  }
  return safe;
}

/**
 * @param what A fixed text, so the same problem always reads the same and is one issue.
 * @param fields What changes from time to time. Cloudflare can filter on it.
 * @param error What was thrown. Its kind, its code and its place are logged, and not its text.
 */
export function logError<const W extends string, const F extends { [K in LogField]?: Value }>(
  what: Fixed<W>,
  fields?: { [K in keyof F]: K extends LogField ? Fixed<F[K]> : never },
  error?: unknown,
): void {
  const seen = looksLike(what);
  const where = seen ? "a text that isn't fixed" : what;
  if (seen) reportPrivate(where, "what", seen);
  const rest = safeFields(where, fields ?? {});
  if (error === undefined) return output.write({ message: where, ...rest });
  const safe = withoutText(error, `${where}: `);
  output.write(safe.error, rest);
  if (safe.found) reportPrivate(where, "the text of the error", safe.found);
}

const LIBRARIES = ["vinext", "Better Auth", "prisma"] as const;

/** On a deployed Worker, what a library writes itself is logged without its text too: who wrote it, and from where. */
export function guardConsole(target: Pick<Console, "error" | "warn"> = console): void {
  if (output.guarded) return;
  output.guarded = true;
  output.write = target.error.bind(target);
  const guarded = (...args: unknown[]) => {
    const texts = args.filter((each) => typeof each === "string");
    const library = LIBRARIES.find((name) => texts.some((text) => text.toLowerCase().includes(name.toLowerCase()))) ?? "unknown";
    logError("a library wrote to the log", { library }, args.find((each) => each instanceof Error) ?? new Error());
    const looks = texts.map(looksLike).find((kind) => kind && kind !== "long text");
    if (looks) reportPrivate("a library wrote to the log", "its text", looks);
  };
  target.error = guarded;
  target.warn = guarded;
}
