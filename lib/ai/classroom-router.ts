// Text from Haiku, through CTP's classroom router (docs/ai.md). The router
// speaks OpenAI's chat format, for Claude too, and holds the provider's key, so
// this Worker only has a key for the router. This file is the one place that
// knows its format.
//
// Without the three settings there's no Haiku, and every caller has something
// written to show instead. That is how local work and CI run.

import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";

export type RouterMessage = { role: "system" | "user" | "assistant"; content: string };
export type RouterRequest = {
  messages: RouterMessage[];
  /** The shape of the JSON that comes back. */
  reply: { name: string; schema: Record<string, unknown> };
};
export type Tokens = { tokensIn: number; tokensOut: number };
/** "unavailable" when the router can't be used right now, "unusable" when an answer came but there's nothing in it to show. */
export type RouterAnswer = ({ ok: true; json: unknown } | { ok: false; reason: "unavailable" | "unusable" }) & Tokens;
export type AskRouter = (request: RouterRequest) => Promise<RouterAnswer>;

/** Thinking counts too. Enough for a short answer, and it can't run away. */
export const MAX_REPLY_TOKENS = 3_000;
const TIMEOUT_MS = 20_000;
const RETRY_AFTER_MS = 1_000;

/**
 * Who a request is for: the id of their account here, for the router's own count of who used what.
 * Null when it's for nobody. It only goes in a header to the router, never in a message, so Claude doesn't get it.
 */
export type OnBehalfOf = string | null;
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** An id as the router takes it. Anything else is left out, because the router would refuse it. */
export const routerUserId = (id: OnBehalfOf) => (id !== null && USER_ID.test(id) ? id : null);

type Settings = { url: string; key: string; model: string };

/** On your own computer the address can be Anthropic's (docs/ai.md), and no id goes to a provider. */
const isProvider = (url: string) => /(^|\.)anthropic\.com$/.test(new URL(url).hostname);

function settingsFrom(env: RuntimeEnv): Settings | null {
  const [url, key, model] = ["CLASSROOM_ROUTER_URL", "CLASSROOM_ROUTER_KEY", "CLASSROOM_ROUTER_MODEL"].map((name) => stringVar(env, name));
  if (!url || !key || !model) return null;
  // The key and what a fellow wrote go to this address.
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) {
    console.error("classroom router: CLASSROOM_ROUTER_URL has to start with https://, so it's off");
    return null;
  }
  return { url: `${url.replace(/\/+$/, "")}/chat/completions`, key, model };
}

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

/** Lets go of an answer nobody reads. A connection that already broke is no reason to stop. */
const drop = (response: Response | null) => response?.body?.cancel().catch(() => {});

/** The same shape in words. A router that turns this into another format for Claude may leave `response_format` out. */
const inThisShape = (schema: Record<string, unknown>) => `Answer with one JSON object in this shape, and nothing around it:\n${JSON.stringify(schema)}`;
const withShape = ([first, ...rest]: RouterMessage[], schema: Record<string, unknown>): RouterMessage[] =>
  first?.role === "system" ? [{ role: "system", content: `${first.content}\n\n${inThisShape(schema)}` }, ...rest] : [{ role: "system", content: inThisShape(schema) }, ...(first ? [first, ...rest] : [])];
/** Without `response_format`, Claude can put its JSON in a code block. */
const unwrap = (text: string) => /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/.exec(text)?.[1] ?? text;

type Completion = { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } } | null;

export function makeAsk(settings: Settings, onBehalfOf: OnBehalfOf, { fetcher = fetch, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: { fetcher?: typeof fetch; wait?: (ms: number) => Promise<void> } = {}): AskRouter {
  const id = isProvider(settings.url) ? null : routerUserId(onBehalfOf);
  const headers = { "content-type": "application/json", authorization: `Bearer ${settings.key}`, ...(id ? { "x-on-behalf-of": id } : {}) };
  const post = async (body: string): Promise<Response | null> => {
    try {
      return await fetcher(settings.url, { method: "POST", headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return null;
    }
  };

  return async ({ messages, reply }) => {
    const body = JSON.stringify({
      model: settings.model,
      messages: withShape(messages, reply.schema),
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
      console.error(`classroom router: ${response ? response.status : "no answer"}`);
      await drop(response);
      return { ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 };
    }

    const completion = (await response.json().catch(() => null)) as Completion;
    const tokens = { tokensIn: count(completion?.usage?.prompt_tokens), tokensOut: count(completion?.usage?.completion_tokens) };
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

/** The router, for one person's requests. Null when it isn't set up here. */
export async function getRouter(onBehalfOf: OnBehalfOf, env?: RuntimeEnv): Promise<AskRouter | null> {
  const settings = settingsFrom(env ?? (await readRuntimeEnv()));
  return settings && makeAsk(settings, onBehalfOf);
}

/** For a page that only has to know if there's help from Claude. */
export const hasRouter = async (env?: RuntimeEnv): Promise<boolean> => settingsFrom(env ?? (await readRuntimeEnv())) !== null;
