// Being a made-up person on staging, to build and test what someone else sees (docs/auth.md).
//
// Staging's own database also has the names and emails of whoever signed in there. So a made-up person never works with that
// one. Their whole request gets other settings: a second database with made-up people only, and nothing that reaches
// anyone or anything outside, apart from the test router with its sample answers. worker/index.ts decides it for each request, and readRuntimeEnv() and withDb() go by it.
//
// It can't be on for production: the name of the Worker and the switch are both in wrangler.jsonc, for staging alone.

import type { RuntimeEnv } from "../env";
import type { Role } from "../roles";

export const STAGING_WORKER = "ctp-platform-staging";
/** Always answered as whoever really is signed in. */
export const SAMPLE_SIGN_IN = "/api/staging/sign-in";
export const SAMPLE_PAGE = "/staging/people";
export const SAMPLE_HOURS = 8;

const SESSION = "better-auth.session_token";
const SAMPLE = "ctp-sample.session_token";
const SECURE = "__Secure-";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return "";
  }
}

/** Every one of these has to hold. No header of a request counts, only the app's own settings. */
export const samplesOn = (env: RuntimeEnv): boolean => env.WORKER_NAME === STAGING_WORKER && env.SAMPLE_PEOPLE === "1" && hostOf(text(env.BETTER_AUTH_URL)).split(".")[0] === STAGING_WORKER;
/** This request is a made-up person's. */
export const isSample = (env: RuntimeEnv): boolean => env.IS_SAMPLE === "1";

/**
 * Whoever signed in to staging with GitHub, staff included. Only GitHub's own answer ever sets the login. An EPL partner signs in with
 * an email link, so they stay out, also with a login from an earlier role. So does a dropped fellow.
 */
export const mayBeSample = ({ roles, githubLogin, dropped }: { roles: readonly Role[]; githubLogin: string | null; dropped: boolean }): boolean => githubLogin !== null && !dropped && !roles.includes("EPL_PARTNER");

/** The database next to staging's own, on the same server. */
export function samplesUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (url.pathname.length < 2) throw new Error("DATABASE_URL has no name of a database in it");
  if (url.pathname.endsWith("_samples")) throw new Error("DATABASE_URL is the made-up people's database already");
  url.pathname += "_samples";
  return url.href;
}

/** A key of its own, so a cookie from one side is worth nothing on the other. */
async function secretFor(secret: string): Promise<string> {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes.encode("ctp-sample-people")))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The name of the test router's Worker. It has sample answers and keys of its own. */
const TEST_ROUTER = "ctp-sample-router";
const ROUTER_ADDRESSES = ["CLASSROOM_ROUTER_URL", "CLASSROOM_ROUTER_USAGE_URL"];
const ROUTER_SETTINGS = [...ROUTER_ADDRESSES, "CLASSROOM_ROUTER_KEY", "CLASSROOM_ROUTER_MODEL", ...["USAGE", "CREATE", "PAUSE", "LIMITS", "BACKENDS", "VOICES", "SCOPES", "BROUGHT"].map((name) => `CLASSROOM_ROUTER_${name}_TOKEN`)];

/** Staging's settings for the router, when every address in them is the test router on staging's own account. Otherwise none, so no other router gets a request. */
export function testRouterSettings(env: RuntimeEnv): RuntimeEnv {
  const account = hostOf(text(env.BETTER_AUTH_URL)).split(".").slice(1).join(".");
  const addresses = ROUTER_ADDRESSES.map((name) => text(env[name])).filter(Boolean);
  const isTest = (address: string) => URL.canParse(address) && new URL(address).origin === `https://${TEST_ROUTER}.${account}`;
  if (!/^[a-z0-9-]+\.workers\.dev$/.test(account) || addresses.length === 0 || !addresses.every(isTest)) return {};
  return Object.fromEntries(ROUTER_SETTINGS.flatMap((name) => (text(env[name]) ? [[name, text(env[name])]] : [])));
}

/** What works for a made-up person now, for the page to pick one. Each part needs settings of its own. */
export function testRouterInWords(env: RuntimeEnv): string {
  const settings = testRouterSettings(env);
  const has = (...names: string[]) => names.every((name) => name in settings);
  const ai = has("CLASSROOM_ROUTER_URL", "CLASSROOM_ROUTER_KEY", "CLASSROOM_ROUTER_MODEL") ? "AI answers with sample text." : "AI isn't set up here yet.";
  return `${ai} ${has("CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_USAGE_TOKEN") ? "Keys only work with a test router." : "Keys aren't set up here yet."}`;
}

/** Only what's named here. So there's no email, Slack, GitHub or file storage, also when staging gets a new one, and no router but the test one. */
export async function samplesEnv(env: RuntimeEnv): Promise<RuntimeEnv> {
  const [database, secret] = [text(env.DATABASE_URL), text(env.BETTER_AUTH_SECRET)];
  if (!database || !secret) throw new Error("Staging has no database or secret");
  const kv = env.AUTH_KV as { get(key: string): Promise<string | null>; put(key: string, value: string, options?: object): Promise<void> } | undefined;
  return {
    IS_SAMPLE: "1",
    WORKER_NAME: env.WORKER_NAME,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: await secretFor(secret),
    DATABASE_URL: samplesUrl(database),
    ...testRouterSettings(env),
    ...(kv ? { AUTH_KV: { get: (key: string) => kv.get(`samples:${key}`), put: (key: string, value: string, options?: object) => kv.put(`samples:${key}`, value, options) } } : {}),
  };
}

type Kept = { getStore(): boolean | undefined };
/** The Worker's entry and the app are built apart, so they share it here. */
export const KEPT_AS = Symbol.for("ctp.staging.samples");

/** The settings for this request. On staging, work that isn't part of a request we know gets none, instead of the wrong ones. */
export async function forThisRequest(env: RuntimeEnv): Promise<RuntimeEnv> {
  if (!samplesOn(env)) return env;
  const sample = (globalThis as { [KEPT_AS]?: Kept })[KEPT_AS]?.getStore();
  if (sample === undefined) throw new Error("Nobody said whose request this is");
  return sample ? samplesEnv(env) : env;
}

const prefixFor = (env: RuntimeEnv) => (text(env.BETTER_AUTH_URL).startsWith("https:") ? SECURE : "");
export const sampleCookie = (env: RuntimeEnv, value: string, seconds: number) => `${prefixFor(env)}${SAMPLE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${prefixFor(env) ? "; Secure" : ""}`;

/** The same request with the made-up person's session in place of their own, or null when it's an ordinary one. */
export function asSample(request: Request, env: RuntimeEnv): Request | null {
  if (!samplesOn(env) || new URL(request.url).pathname === SAMPLE_SIGN_IN) return null;
  const cookies = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const nameOf = (cookie: string) => cookie.split("=")[0]!;
  const sample = cookies.find((cookie) => nameOf(cookie) === `${prefixFor(env)}${SAMPLE}`);
  if (!sample) return null;
  const headers = new Headers(request.headers);
  const others = cookies.filter((cookie) => cookie !== sample && !nameOf(cookie).includes("better-auth"));
  headers.set("cookie", [...others, `${prefixFor(env)}${SESSION}${sample.slice(nameOf(sample).length)}`].join("; "));
  return new Request(request, { headers });
}

/** What the answer to a made-up person sets is theirs, so signing out there brings back whoever they really are. */
export function fromSample(response: Response): Response {
  const set = response.headers.getSetCookie();
  if (!set.some((cookie) => cookie.includes("better-auth"))) return response;
  const answer = new Response(response.body, response);
  answer.headers.delete("set-cookie");
  for (const cookie of set) {
    const name = cookie.split("=")[0]!;
    if (name.endsWith(SESSION)) answer.headers.append("set-cookie", name.replace(SESSION, SAMPLE) + cookie.slice(name.length));
    else if (!name.includes("better-auth")) answer.headers.append("set-cookie", cookie);
  }
  return answer;
}
