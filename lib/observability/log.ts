// The one way to log a problem on the server (docs/observability.md).
//
//   logError("router.backends.refused", { status: response.status });
//   logError("events.event.not_saved", { event: "core.profile.viewed" }, error);
//
// The name is from the list in lib/problems.ts. Each field here has its own words, or takes a number or an id
// of ours. That's looked at twice: by the types, and again when it runs. So when something private comes
// through all the same, it's left out, and a log of its own says where, and never what.

import type { MailFailure } from "../email";
import { isCatalogued, type EventName } from "../events/catalog";
import { isProblem, PROBLEMS, type Problem } from "../problems";
import { SLACK_TEAMS, type SlackTeam } from "../slack/teams";
import { looksLike, ROW_ID, withoutText, type PrivateKind } from "./private";
import type { AppRoutes } from "./usage";

declare const __APP_ROUTES__: AppRoutes | undefined;
declare const __APP_VERSION__: string | undefined;

declare const checked: unique symbol;
/** An id that rowId() looked at. */
export type RowId = string & { readonly [checked]: "id" };
/** The pattern of a page that routeName() looked at. */
export type RouteName = string & { readonly [checked]: "route" };

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const ROUTE_TYPES = ["render", "route", "action", "middleware", "proxy"] as const;
const LIBRARIES = ["vinext", "Better Auth", "prisma", "unknown"] as const;
/** What Slack answers when it says no. The rest is "other". */
const SLACK_CODES = ["not_in_channel", "channel_not_found", "is_archived", "invalid_auth", "token_revoked", "token_expired", "account_inactive", "missing_scope", "no_permission", "restricted_action", "ratelimited", "rate_limited", "invalid_blocks", "msg_too_long", "internal_error", "fatal_error", "service_unavailable", "other"] as const;
const FAILURES: Record<MailFailure, true> = { daily_limit: true, busy: true, undeliverable: true, not_configured: true, unavailable: true, failed: true };

/** Every field that a log can have, and what fits in it. A new one is added here, with its words. */
export type LogFields = {
  auditEntries?: RowId[];
  auditEntry?: RowId | null;
  count?: number;
  /** A product event from lib/events/catalog.ts. */
  event?: EventName;
  /** Why an email wasn't sent. */
  failure?: MailFailure;
  library?: (typeof LIBRARIES)[number];
  method?: (typeof METHODS)[number];
  /** The pattern of a page or a route handler, like /people/[id]. */
  route?: RouteName | null;
  routeType?: (typeof ROUTE_TYPES)[number];
  slack?: (typeof SLACK_CODES)[number];
  /** The HTTP status of an answer. */
  status?: number | null;
  /** The platform team whose channel it was. */
  team?: SlackTeam;
};

const oneOf = (words: readonly string[]) => (value: unknown) => typeof value === "string" && words.includes(value);
const whole = (from: number, to: number) => (value: unknown) => Number.isInteger(value) && (value as number) >= from && (value as number) <= to;
const isRowId = (value: unknown) => typeof value === "string" && ROW_ID.test(value);
const ourRoutes = () => (typeof __APP_ROUTES__ === "undefined" ? [] : [...__APP_ROUTES__!.pages, ...__APP_ROUTES__!.handlers]);

const FITS: Record<keyof LogFields, (value: unknown) => boolean> = {
  auditEntries: (value) => Array.isArray(value) && value.every(isRowId),
  auditEntry: isRowId,
  count: whole(0, 1_000_000),
  event: (value) => typeof value === "string" && isCatalogued(value),
  failure: (value) => typeof value === "string" && Object.hasOwn(FAILURES, value),
  library: oneOf(LIBRARIES),
  method: oneOf(METHODS),
  route: (value) => oneOf(ourRoutes())(value),
  routeType: oneOf(ROUTE_TYPES),
  slack: oneOf(SLACK_CODES),
  status: whole(100, 599),
  team: oneOf(SLACK_TEAMS),
};

/** The id of a row of ours, or null for anything else. */
export const rowId = (id: unknown) => (isRowId(id) ? (id as RowId) : null);
/** The pattern of one of our own pages, like /people/[id], or null. An address isn't one. */
export const routeName = (route: unknown) => (FITS.route(route) ? (route as RouteName) : null);
/** Every method there is a field for, to find one with. */
export const methodName = (method: unknown) => METHODS.find((each) => each === method);
export const slackCode = (code: unknown) => SLACK_CODES.find((each) => each === code) ?? "other";
export const routeTypeName = (type: unknown) => ROUTE_TYPES.find((each) => each === type);

const output = { write: (line: object) => console.error(line), guarded: false };
/** One object, because Cloudflare can only filter on the fields of a log that is one. */
const write = (problem: Problem, rest: object) => output.write({ message: PROBLEMS[problem], problem, version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "none", ...rest });

/** Says that something private came by, with where and what kind. All three are our own words. */
function reportPrivate(where: Problem | "a problem that isn't on the list", field: keyof LogFields | "problem" | "a field that isn't on the list" | "the text of the error" | "the text", looks: PrivateKind) {
  write("log.private.left_out", { where, field, looks });
}

/**
 * @param problem A name from lib/problems.ts, so the same problem always reads the same.
 * @param fields What changes from time to time. Cloudflare can filter on it.
 * @param error What was thrown. Its kind, its code and its place are logged, and not its text.
 */
export function logError(problem: Problem, fields: LogFields = {}, error?: unknown): void {
  // A cast can get past the types, so everything is looked at again.
  const known = isProblem(problem);
  const where = known ? problem : "a problem that isn't on the list";
  if (!known) reportPrivate(where, "problem", looksLike(problem));
  const safe: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (!Object.hasOwn(FITS, name)) reportPrivate(where, "a field that isn't on the list", looksLike(value));
    else if (value === null || FITS[name as keyof LogFields](value)) safe[name] = value;
    else reportPrivate(where, name as keyof LogFields, looksLike(value));
  }
  const { found = null, kind, ...rest } = error === undefined ? {} : withoutText(error);
  if (known) write(problem, { ...safe, ...(kind ? { error: kind, ...rest } : {}) });
  if (found) reportPrivate(where, "the text of the error", found);
}

/** What writes to the console. All of them end up in Cloudflare's logs. */
const WRITES = ["assert", "count", "countReset", "debug", "dir", "dirxml", "error", "group", "groupCollapsed", "info", "log", "table", "timeEnd", "timeLog", "timeStamp", "trace", "warn"] as const;

/** What runs a function later, when no request is there to catch its error. */
const LATER = ["setTimeout", "setInterval", "setImmediate", "queueMicrotask"] as const;

type Target = { console: Partial<Record<string, unknown>>; reportError?: unknown; addEventListener?: unknown } & { [K in (typeof LATER)[number]]?: unknown };

/**
 * On a deployed Worker, nothing else gets into the log: what a library or a console line of
 * ours writes is logged without its text, so only that it did, and from where.
 */
export function guardConsole(target: Target = globalThis as unknown as Target): void {
  if (output.guarded) return;
  output.guarded = true;
  output.write = (target.console.error as (line: object) => void).bind(target.console);
  const byItself = (args: unknown[]) => {
    const texts = args.filter((each) => typeof each === "string");
    const library = LIBRARIES.find((name) => texts.some((text) => text.toLowerCase().includes(name.toLowerCase()))) ?? "unknown";
    logError("log.console.by_itself", { library }, args.find((each) => each instanceof Error) ?? new Error());
    const looks = texts.map(looksLike).find((kind) => kind !== "other text" && kind !== "long text");
    if (looks) reportPrivate("log.console.by_itself", "the text", looks);
  };
  for (const name of WRITES) {
    if (typeof target.console[name] !== "function") continue;
    target.console[name] = (...args: unknown[]) => {
      // It only writes when the first one is false.
      if (name === "assert" && args[0]) return;
      byItself(args);
    };
  }
  for (const name of LATER) {
    const run = target[name];
    if (typeof run !== "function") continue;
    target[name] = (work: unknown, ...rest: unknown[]) => {
      if (typeof work !== "function") return Reflect.apply(run, target, [work, ...rest]);
      const safely = (...args: unknown[]) => {
        try {
          return Reflect.apply(work, target, args) as unknown;
        } catch (error) {
          logError("app.error.uncaught", {}, error);
        }
      };
      return Reflect.apply(run, target, [safely, ...rest]);
    };
  }
  if (typeof target.reportError === "function") target.reportError = (error: unknown) => logError("app.error.uncaught", {}, error);
  if (typeof target.addEventListener !== "function") return;
  // Cloudflare writes these down with their whole text, unless someone says they're taken care of.
  const caught = (event: Event & { error?: unknown; reason?: unknown }) => {
    event.preventDefault();
    logError("app.error.uncaught", {}, event.reason ?? event.error ?? null);
  };
  target.addEventListener("error", caught);
  target.addEventListener("unhandledrejection", caught);
}
