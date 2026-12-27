// The keys that the stand-in router makes (stand-in-router.mjs), and the sample answers they get. Never deployed.
// No AI reads anything here, and nothing leaves the computer.

import { randomBytes } from "node:crypto";

/** In every key it makes, so nobody takes one for a real key. */
export const PRACTICE_KEY = "sk-PRACTICE-not-a-real-key-";
const SAMPLE = "This is a sample answer from the practice router. No AI read your message.";
const WHY = { off: "This key is turned off.", paused: "This key is paused.", expired: "This key's last day is over." };

export const newSecret = (id) => `${PRACTICE_KEY}${id}-${randomBytes(6).toString("hex")}`;
export const sentKey = ({ authorization = "", "x-api-key": other = "" }) => (authorization.startsWith("Bearer ") ? authorization.slice(7) : other).trim();

/** Why this key can't ask this model now, or null. `left` says what a key has left of a model's limit. */
export function refusal(key, model, left) {
  if (!key) return { status: 401, message: "The practice router doesn't know this key." };
  const state = key.expires && Date.parse(key.expires) <= Date.now() ? "expired" : key.state;
  if (WHY[state]) return { status: 401, message: WHY[state] };
  if (!key.scopes.includes(model)) return { status: 403, message: `This key can't use ${String(model).slice(0, 40)}. It has ${key.scopes.join(", ")}.` };
  return left(key, model) > 0 ? null : { status: 429, message: `This key is at its limit for ${model}.` };
}

const words = (text) => Math.max(1, Math.round(text.length / 4));
const events = (list) => list.map(([event, data]) => `${event ? `event: ${event}\n` : ""}data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`).join("");

/** A sample answer in OpenAI's format, or in Anthropic's for Claude Code. All at once, or in parts for `stream`. */
export function sampleAnswer(path, { model, stream }, body) {
  const used = { in: words(body), out: words(SAMPLE) };
  const id = `practice-${randomBytes(4).toString("hex")}`;
  if (path === "/v1/messages") {
    const usage = { input_tokens: used.in, output_tokens: used.out };
    const message = { id, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage };
    if (!stream) return { used, text: JSON.stringify({ ...message, content: [{ type: "text", text: SAMPLE }], stop_reason: "end_turn" }) };
    return { used, stream: true, text: events([
      ["message_start", { type: "message_start", message }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: SAMPLE } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: used.out } }],
      ["message_stop", { type: "message_stop" }],
    ]) };
  }
  const about = { id, created: Math.floor(Date.now() / 1000), model };
  const usage = { prompt_tokens: used.in, completion_tokens: used.out, total_tokens: used.in + used.out };
  if (!stream) return { used, text: JSON.stringify({ ...about, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: SAMPLE }, finish_reason: "stop" }], usage }) };
  const part = (delta, finish_reason = null) => ["", { ...about, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] }];
  return { used, stream: true, text: events([part({ role: "assistant", content: SAMPLE }), part({}, "stop"), ["", "[DONE]"]]) };
}

/** What the made keys did, by day, key and model. */
export function makeLog(rows = []) {
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    rows,
    add(key, model, used) {
      const day = today();
      let row = rows.find((one) => one.day === day && one.key_id === key.id && one.model === model);
      if (!row) rows.push((row = { day, key_id: key.id, model, requests: 0, tokens_in: 0, tokens_out: 0 }));
      row.requests += 1;
      row.tokens_in += used.in;
      row.tokens_out += used.out;
    },
    /** The sums of the last days, one row for each different `by`. */
    sums(days, by) {
      const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      const sums = new Map();
      for (const row of rows.filter(({ day }) => day >= from)) {
        const about = Object.fromEntries(by.map((name) => [name, row[name]]));
        const sum = sums.get(JSON.stringify(about)) ?? { ...about, requests: 0, tokens_in: 0, tokens_out: 0 };
        for (const name of ["requests", "tokens_in", "tokens_out"]) sum[name] += row[name];
        sums.set(JSON.stringify(about), sum);
      }
      return [...sums.values()];
    },
  };
}
