// Text from Haiku, through CTP's classroom router (docs/ai.md). The router
// speaks OpenAI's chat format, for Claude too, and holds the provider's key, so
// this Worker only has a key for the router. This file is the one place that
// knows its format.
//
// Without the three settings there's no Haiku, and every caller has something
// written to show instead. That is how local work and CI run.

import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import { logError } from "../observability/log";

export type RouterMessage =
  | { role: "user" | "assistant"; content: string }
  /** `fixed` is how `content` starts, when that's the same in many requests. Nothing about one fellow belongs in it. */
  | { role: "system"; content: string; fixed?: string };
export type RouterRequest = {
  messages: RouterMessage[];
  /** The shape of the JSON that comes back. */
  reply: { name: string; schema: Record<string, unknown> };
};
/** What the answers said they used. `tokensCached` and `tokensStored` are the parts of `tokensIn` that Claude read from its cache and put there. Null when it didn't say: we never guess. */
export type Tokens = { tokensIn: number; tokensOut: number; tokensCached: number | null; tokensStored: number | null };
export const noTokens = (): Tokens => ({ tokensIn: 0, tokensOut: 0, tokensCached: 0, tokensStored: 0 });
/** What an answer has at least. */
type Told = Pick<Tokens, "tokensIn" | "tokensOut"> & Partial<Tokens>;
export function addTokens(to: Tokens, { tokensIn, tokensOut, tokensCached = null, tokensStored = null }: Told) {
  to.tokensIn += tokensIn;
  to.tokensOut += tokensOut;
  if (tokensIn === 0) return; // no request, so nothing to say about it
  const sum = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
  to.tokensCached = sum(to.tokensCached, tokensCached);
  to.tokensStored = sum(to.tokensStored, tokensStored);
}
/** "unavailable" when the router can't be used right now, "unusable" when an answer came but there's nothing in it to show. */
export type RouterAnswer = ({ ok: true; json: unknown } | { ok: false; reason: "unavailable" | "unusable" }) & Told;
export type AskRouter = (request: RouterRequest) => Promise<RouterAnswer>;

/** Thinking counts too. Enough for a short answer, and it can't run away. */
export const MAX_REPLY_TOKENS = 3_000;
const TIMEOUT_MS = 20_000;
const RETRY_AFTER_MS = 1_000;

type Settings = { url: string; key: string; model: string };

/** Up to `/v1`. Whoever makes a key puts it in their tool too. Null when it isn't set, or isn't one to send a key to. */
export function routerAddress(env: RuntimeEnv): string | null {
  const url = stringVar(env, "CLASSROOM_ROUTER_URL");
  if (!url) return null;
  // The key and what a fellow wrote go to this address.
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) {
    logError("router.chat.wrong_address");
    return null;
  }
  return url.replace(/\/+$/, "");
}

function settingsFrom(env: RuntimeEnv): Settings | null {
  const [key, model] = ["CLASSROOM_ROUTER_KEY", "CLASSROOM_ROUTER_MODEL"].map((name) => stringVar(env, name));
  const address = key && model ? routerAddress(env) : null;
  return address && key && model ? { url: `${address}/chat/completions`, key, model } : null;
}

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

/** Lets go of an answer nobody reads. A connection that already broke is no reason to stop. */
const drop = (response: Response | null) => response?.body?.cancel().catch(() => {});

/**
 * The system message in two parts, with a mark on the one that stays the same, so Claude can keep it ready for
 * 5 minutes. A router that doesn't know the mark joins the parts with a line break, and gets the same text as before.
 */
const inParts = (message: RouterMessage) => {
  if (message.role !== "system") return message;
  const { role, content, fixed } = message;
  if (!fixed || !content.startsWith(fixed)) return { role, content };
  const rest = content.slice(fixed.length).replace(/^\n/, "");
  return { role, content: [{ type: "text", text: fixed, cache_control: { type: "ephemeral" } }, ...(rest ? [{ type: "text", text: rest }] : [])] };
};
/** A router that leaves `response_format` out can get its JSON in a code block. */
const unwrap = (text: string) => /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/.exec(text)?.[1] ?? text;

type Completion = { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown; cache_write_tokens?: unknown } | null } } | null;

export function makeAsk(settings: Settings, { fetcher = fetch, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: { fetcher?: typeof fetch; wait?: (ms: number) => Promise<void> } = {}): AskRouter {
  const post = async (body: string): Promise<Response | null> => {
    try {
      return await fetcher(settings.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${settings.key}` }, body, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return null;
    }
  };

  return async ({ messages, reply }) => {
    const body = JSON.stringify({
      model: settings.model,
      messages: messages.map(inParts),
      max_tokens: MAX_REPLY_TOKENS,
      reasoning_effort: "low",
      response_format: { type: "json_schema", json_schema: { name: reply.name, strict: true, schema: reply.schema } },
    });
    let response = await post(body);
    // Everyone shares the platform's key, so a full second is worth one more try. A timeout isn't: they've waited long enough.
    if (response && (response.status === 429 || response.status >= 500)) {
      await drop(response);
      await wait(RETRY_AFTER_MS);
      response = await post(body);
    }
    if (!response?.ok) {
      // The status only. The body could repeat what a fellow wrote.
      logError("router.chat.no_answer", { status: response?.status ?? null });
      await drop(response);
      return { ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 };
    }

    const completion = (await response.json().catch(() => null)) as Completion;
    const usage = completion?.usage;
    const tokensIn = count(usage?.prompt_tokens);
    const part = (value: unknown) => (typeof value === "number" ? Math.min(tokensIn, count(value)) : null);
    const details = usage?.prompt_tokens_details;
    const tokens = { tokensIn, tokensOut: count(usage?.completion_tokens), tokensCached: part(details?.cached_tokens), tokensStored: part(details?.cache_write_tokens) };
    const choice = completion?.choices?.[0];
    const text = choice?.message?.content;
    // Anything but "stop" was cut off or declined.
    if (choice?.finish_reason !== "stop" || typeof text !== "string") return { ok: false, reason: "unusable", ...tokens };
    try {
      return { ok: true, json: JSON.parse(unwrap(text)), ...tokens };
    } catch {
      return { ok: false, reason: "unusable", ...tokens };
    }
  };
}

/** Null when the router isn't set up here. */
export async function getRouter(env?: RuntimeEnv): Promise<AskRouter | null> {
  const settings = settingsFrom(env ?? (await readRuntimeEnv()));
  return settings && makeAsk(settings);
}
