// The practice router: it stands in for CTP's classroom router, so the homework help, the Keys page and the admin pages
// can be worked on with no real key and no cost (docs/ai.md). Same format, made-up replies and numbers. Never deployed.
//
// `pnpm local` starts it by itself. `pnpm homework:router` runs it alone. Only this computer can reach it.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { practiceSettings, PRACTICE_PORT } from "../local/practice.mjs";
import { makeLog, newSecret, PRACTICE_KEY, refusal, sampleAnswer, sentKey } from "./practice-keys.mjs";
import { makeBackends, usageReport } from "./stand-in-backends.mjs";
import { answerBrought, broughtNow, countBrought, offersModel, refusesBrought, startBrought } from "./stand-in-brought.mjs";
import { answerModels } from "./stand-in-models.mjs";
import { answerVoices } from "./stand-in-voices.mjs";

/** A made-up reply for each shape the platform asks for, by the shape's name. */
const REPLIES = {
  // "danger" is flagged the way real trouble is.
  brainstorm_trouble: ({ messages }) => ({ in_trouble: messages.at(-1).content.includes("danger") }),
  // A card from the idea, and a question back.
  brainstorm: ({ messages }) => {
    const idea = messages.at(-1).content.split("<idea>")[1]?.split("</idea>")[0].trim() ?? "";
    const one = { kind: "card", about: "", by: "", field: "", title: "", text: "", size: "", week: null };
    return {
      suggestions: idea ? [{ ...one, title: idea.split("\n")[0].slice(0, 80), text: "Someone who isn't on the team tries it and it works.", size: "small" }, { ...one, kind: "question", text: "This is a made-up question. Who would try it first?" }] : [],
    };
  },
  hint: () => ({ hint: "This is a made-up hint. Read the first line you wrote out loud. What is it for?" }),
  // Picks a label it may use. "danger" in a message is flagged the way real trouble is.
  interview_reply: ({ schema, messages }) => {
    // On a design problem: "a server" is drawn, "how many?" is answered, and "a server. How many?" is both.
    const typed = messages.at(-1).content.split("<message>")[1]?.split("</message>")[0].trim() ?? "";
    const draw = Boolean(schema.properties.draw) && /^(there|add|draw|a|an|the)\b/i.test(typed);
    // "to the first one" and "diagram 2" name another one than the open one.
    const open = Number(/<open_diagram>(\d)<\/open_diagram>/.exec(messages.at(-1).content)?.[1] ?? 1);
    const pick = schema.properties.diagram ? { diagram: /\bfirst\b/i.test(typed) ? 1 : Number(/diagram (\d)/i.exec(typed)?.[1] ?? open) } : {};
    if (draw && !typed.includes("?")) return { kind: "drawing", reply: "", covered: true, in_trouble: false, draw, ...pick };
    const kinds = schema.properties.kind.enum.filter((kind) => kind !== "drawing");
    const asks = Boolean(schema.properties.answered) && typed.includes("?");
    const kind = kinds.includes("closing") && !asks ? "closing" : asks ? "answer" : kinds[messages.length % kinds.length];
    const reply = kind === "answer" ? `This is a made-up answer. The real one comes from the facts.${asks ? " So what would you say?" : ""}` : "This is a made-up question. What would you try first?";
    return { kind, reply, covered: true, in_trouble: messages.at(-1).content.includes("danger"), ...(schema.properties.draw ? { draw } : {}), ...pick, ...(schema.properties.answered ? { answered: !asks } : {}) };
  },
  // Takes the first thing each one said, because the turns have to be in the log.
  log_moments: ({ messages }) => {
    const lines = messages[1].content.split("\n");
    const mine = lines.findIndex((line) => line.startsWith("You: ") && !line.includes("[hidden]"));
    const next = lines.findIndex((line, at) => at > mine && line.startsWith("Agent: ") && !line.includes("[hidden]"));
    const turn = (who, at) => ({ who, said: lines[at].slice(who.length + 2).slice(0, 120).trim() });
    return { moments: mine >= 0 && next >= 0 ? [{ turns: [turn("You", mine), turn("Agent", next)], why: "This is a made-up reason why it shows good work." }] : [], advice: "This is made-up advice for next time." };
  },
  // A table named after the first word they typed, because names have to be theirs.
  table_changes: ({ messages }) => {
    const table = messages[1].content.split("<description>")[1]?.match(/[a-z]+/i)?.[0];
    return { changes: table ? [{ do: "add_table", table }] : [], cant_draw: false };
  },
  // The same for a system: a box.
  system_changes: ({ messages }) => {
    const table = messages[1].content.split("<description>")[1]?.match(/[a-z]+/i)?.[0];
    return { changes: table ? [{ do: "add_piece", table, piece: "box" }] : [], cant_draw: false };
  },
};

const kept = new Map();

const makeRude = (value) => {
  if (typeof value === "string") return value.includes(" ") ? "Here you go.\n```\nreturn answer\n```" : value;
  if (Array.isArray(value)) return value.map(makeRude);
  return typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, makeRude(part)])) : value;
};

/** What to do for each model name. Any other name answers normally. */
const TROUBLE = {
  busy: (_reply, response) => response.writeHead(429).end('{"error":"Too many requests"}'),
  broken: (_reply, response) => response.writeHead(502).end("<html>Bad gateway</html>"),
  // Breaks every check: code, no question.
  rude: (reply) => makeRude(reply),
  slow: (reply) => new Promise((done) => setTimeout(done, 5_000, reply)),
};

/** Made-up keys, and what they spent. The first six ids are given to made-up fellows by the seed. */
const KEYS = [8.4, 2.7, 10, 5.2, 0.8, 0, 6.2].map((used, index) => ({
  id: `0000000${index + 1}`,
  name: `code-${index + 1}`,
  scopes: ["code"],
  code_usd_used_this_month: used,
  code_usd_per_month: 10,
}));
/** For the other models. Nobody has it until staff link it. */
KEYS.push({ id: "00000008", name: "models-1", scopes: ["generate", "vision", "summarize", "image", "speak"] });
/** The seed gives these to a team: one for its live site, and one for where it tries things. */
KEYS.push({ id: "00000009", name: "models-2", scopes: ["generate", "summarize"] }, { id: "0000000a", name: "models-3", scopes: ["generate", "summarize"] });
/** Maya has a second one, which shares the limits of the first (prisma/seed.ts). */
KEYS.push({ id: "0000000b", name: "models-4", scopes: ["generate", "vision", "summarize"], shares: "00000001" });
const USED = { "00000001": { claude: 0.04, claude_month: 0.9, generate: 0.7, summarize: 0.2 }, "00000008": { claude: 0.12, generate: 0.31, vision: 0.004, summarize: 2.6, speak: 1200 }, "00000009": { generate: 1.4, summarize: 2.7 }, "0000000a": { generate: 0.06 } };

const limit = (value, max, more = {}) => ({ value, default: value, set: false, max, unit: "usd", period: "month", ...more });
const LIMITS = {
  code: limit(10, 90),
  claude: limit(3, 30, { period: "hour" }),
  claude_month: limit(20, 1000),
  generate: limit(null, 30),
  vision: limit(null, 30),
  summarize: limit(3, 30),
  image: limit(3, 40),
  speak: limit(4000, 50_000, { unit: "credits" }),
  transcribe: limit(3, 30),
  embed: limit(3, 30),
  decide: limit(3, 30),
  safety: limit(3, 30),
};

/** Tokens in one request. */
const tokens = (value, max) => ({ value, default: value, set: false, min: 1000, max, unit: "tokens", period: "request" });
const TOKENS = { prompt: tokens(60_000, 400_000), reply_code: tokens(3000, 12_000), reply_generate: tokens(1500, 12_000), reply_vision: tokens(1500, 12_000), reply_summarize: tokens(1200, 12_000) };
/** The key whose limits this one spends: its own, or the first one's when they share. */
const first = (key) => KEYS.find(({ id }) => id === key.shares) ?? key;
/** One of the limits, for one key: its own or the one for every key. */
const limitOf = (key, name) => key.own?.[name] ?? LIMITS[name].value;
const promptOf = ({ prompt: own = null }) => ({ limit: Math.max(TOKENS.prompt.value, own ?? 0), own });

const budgetsOf = (each, key = first(each)) => Object.fromEntries(Object.entries(LIMITS).map(([name, { value, unit, period }]) => [name, { used: name === "code" ? (key.code_usd_used_this_month ?? 0) : (USED[key.id]?.[name] ?? 0), limit: key.own?.[name] ?? value, ...(key.own?.[name] === undefined ? {} : { own: true }), unit, period }]));

const backends = makeBackends({ keys: () => KEYS, limitOf });
/** The ones it starts with have made-up use. A key that someone made only has what it did. */
const STARTED_WITH = KEYS.length;
let log = makeLog();

/** The limits that count for a model. Claude's are for both of its models. */
const countsFor = (model) => (["generate", "vision"].includes(model) ? [model, "claude", "claude_month"] : [model]);
const usedOf = (key, name) => budgetsOf(key)[name].used;
const leftOf = (key, model) => Math.min(...countsFor(model).filter((name) => LIMITS[name]).map((name) => (limitOf(first(key), name) ?? Infinity) - usedOf(key, name)));
/** Adds a request. A made-up price, so the numbers on the pages go up. */
function count(key, model, used) {
  const [one, usd] = [first(key), (used.in + used.out * 5) / 1_000_000];
  if (model === "code") one.code_usd_used_this_month = (one.code_usd_used_this_month ?? 0) + usd;
  else for (const name of countsFor(model)) (USED[one.id] ??= {})[name] = (USED[one.id][name] ?? 0) + usd;
  log.add(key, model, used);
}

/** Everything that can change, so it can go in a file: the platform's database keeps which keys there are, too. */
const all = () => ({ KEYS, LIMITS, TOKENS, USED, backends: backends.now(), brought: broughtNow(), log: log.rows });
function load(file) {
  if (!file || !existsSync(file)) return;
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(saved.KEYS) || !Array.isArray(saved.log)) throw new Error("not ours");
    backends.start(saved.backends);
    startBrought(saved.brought);
    KEYS.splice(0, Infinity, ...saved.KEYS);
    for (const [to, from] of [[LIMITS, saved.LIMITS], [TOKENS, saved.TOKENS], [USED, saved.USED]]) Object.assign(to, from);
    log = makeLog(saved.log);
  } catch {
    console.log(`The practice router can't read ${file}, so it starts again.`);
  }
}
function save(file) {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify(all()), { mode: 0o600 });
  renameSync(`${file}.new`, file);
}
/** They have their answer by now, so all that's left is to say it here. The router goes on with what it has in memory. */
function trySave(file) {
  try {
    save(file);
  } catch (error) {
    console.error(`The practice router couldn't save the last change in ${file} (${error.code ?? error.message}). It works until you stop the router, and then it's gone.`);
  }
}
/** Tries a change, and takes it back when all keys together don't fit in the backends anymore, or when it's only a check. */
function change(request, response, apply, show) {
  const check = new URL(request.url, "http://localhost").searchParams.get("check") === "1";
  const parts = [KEYS, LIMITS, TOKENS];
  const saved = structuredClone(parts);
  const before = backends.sums();
  const undo = backends.save();
  const back = () => {
    undo();
    KEYS.splice(0, Infinity, ...saved[0]);
    Object.assign(LIMITS, saved[1]);
    Object.assign(TOKENS, saved[2]);
  };
  const problem = apply();
  if (problem) return back(), response.writeHead(problem).end("{}");
  const { over, warnings } = backends.compare(before);
  if (over.length > 0) return back(), response.writeHead(409).end(JSON.stringify({ error: { message: "All keys together don't fit.", code: "over_backend_limit" }, over }));
  const answer = { ...show(), ...(check ? { check: true } : {}), warnings };
  if (check) back();
  return response.end(JSON.stringify(answer));
}

const MOST = 10_000_000;
const refuse = (response, { status, message }) => response.writeHead(status).end(JSON.stringify({ error: { message } }));

async function answer(request, response) {
  // A web page can't come in under another name that points here.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host ?? "")) return response.writeHead(403).end("{}");
  let body = "";
  for await (const chunk of request) if ((body += chunk).length > MOST) return response.writeHead(413).end("{}");
  response.setHeader("content-type", "application/json");
  const { pathname: path, searchParams } = new URL(request.url, "http://localhost");
  // The only part that a web page may use, and only one of the platform on this computer.
  if (path === "/brought-key") return answerBrought(request, response, { path, searchParams, body, keys: KEYS });
  // A web page can't send this without asking first, and gets no answer to that.
  if (path.startsWith("/admin/") && !request.headers.authorization?.startsWith("Bearer ")) return response.writeHead(401).end("{}");
  if (answerBrought(request, response, { path, searchParams, body, keys: KEYS })) return;
  if (answerModels(request, response, { path, check: searchParams.get("check") === "1", body, keys: KEYS })) return;
  if (["GET", "POST"].includes(request.method) && path === "/admin/keys") {
    if (request.method === "GET") return response.end(JSON.stringify({ shared_limits: true, keys: KEYS.map((each) => {
      const { prompt: _prompt, own: _own, secret: _secret, ...key } = each;
      return { ...key, ...(key.scopes.includes("code") ? { code_usd_used_this_month: first(each).code_usd_used_this_month ?? 0, code_usd_per_month: limitOf(first(each), "code") } : {}), budgets: budgetsOf(each), prompt_tokens: promptOf(first(each)) };
    }) }));
    const { name, scopes = ["generate", "vision"], expires: lastDay, shares_with: other } = JSON.parse(body);
    // Null is a key without a last day, like a team's. The real one leaves it out of its answer then, so this one does too.
    const expires = lastDay ?? undefined;
    const shares = other && KEYS.find((key) => key.id === other);
    if (other && !shares) return response.writeHead(404).end("{}");
    // One for a partner's backend is for that one alone.
    const partner = scopes.find((scope) => scope.includes("/"))?.split("/")[0];
    if (partner && !(lastDay && scopes.every((scope) => scope.startsWith(`${partner}/`) && offersModel(scope)))) return response.writeHead(400).end("{}");
    const more = { ...(shares ? { shares: first(shares).id } : {}), ...(partner ? { backend: partner } : {}) };
    const id = randomBytes(4).toString("hex");
    const secret = newSecret(id);
    const add = () => void KEYS.push({ id, name, scopes, expires, secret, ...more, code_usd_used_this_month: 0, code_usd_per_month: LIMITS.code.value });
    if (searchParams.get("check") !== "1") response.statusCode = 201;
    return change(request, response, add, () => (searchParams.get("check") === "1" ? {} : { id, name, scopes, expires, ...more, key: secret }));
  }
  if (request.method === "GET" && path === "/admin/usage" && !searchParams.has("from")) {
    // Workers AI, which runs one of these, doesn't say what it put in its cache. The oldest key has no counts at all.
    const usage = (key, model, i) => ({ key: key.name, key_id: key.id, model, requests: 40 + i * 13, tokens_in: 90_000 + i * 21_000, tokens_out: 9_000 + i * 1_700, ...(i === 0 ? { cached_read: null, cached_read_of: 0 } : { cached_read: 20_000 + i * 9_000, cached_read_of: 90_000 + i * 21_000 }), ...(model === "code" || i === 0 ? { cached_write: null, cached_write_of: 0 } : { cached_write: 3_000 + i * 500, cached_write_of: 90_000 + i * 21_000 }) });
    // One key, day by day. A new one did nothing yet.
    const days = Number(searchParams.get("days") ?? 30);
    if (searchParams.get("by") === "day") {
      const mine = log.sums(days, ["day", "key_id"]).filter(({ key_id }) => key_id === searchParams.get("key"));
      if (mine.length > 0) return response.end(JSON.stringify({ rows: mine.map(({ key_id: _key, ...row }) => row) }));
      const at = KEYS.findIndex(({ id }) => id === searchParams.get("key"));
      const seen = at < 0 || at >= STARTED_WITH ? [] : Array.from({ length: 6 }, (_, ago) => new Date(Date.now() - (ago * 3 + at) * 86_400_000).toISOString().slice(0, 10));
      return response.end(JSON.stringify({ rows: seen.map((day) => ({ day, requests: 4 + at, tokens_in: 9_000 + at * 700, tokens_out: 800 + at * 90 })) }));
    }
    if (searchParams.get("by") === "day,model") {
      const each = Array.from({ length: days }, (_, ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10));
      const made = log.sums(days, ["day", "model"]);
      const rows = each.flatMap((day, ago) => ["code", "generate", "summarize"].slice(0, 1 + (ago % 3)).map((model, i) => ({ ...usage(KEYS[i], model, i + (ago % 4)), day })));
      return response.end(JSON.stringify({ rows: [...rows, ...made] }));
    }
    return response.end(JSON.stringify({ rows: [
      ...KEYS.slice(0, STARTED_WITH).map((key, i) => usage(key, key.scopes.includes("code") ? "code" : key.scopes[0], i)),
      ...log.sums(days, ["key_id", "model"]).map((row) => ({ ...row, key: KEYS.find(({ id }) => id === row.key_id)?.name ?? row.key_id })),
    ] }));
  }
  if (["GET", "PUT"].includes(request.method) && path === "/admin/limits") {
    const asked = request.method === "PUT" ? JSON.parse(body) : {};
    const changes = [[LIMITS, asked.limits], [TOKENS, asked.tokens]].flatMap(([list, part]) => Object.entries(part ?? {}).map(([name, value]) => ({ list, name, value })));
    if (changes.some(({ list, name, value }) => !list[name] || (value !== null && (value > list[name].max || value < (list[name].min ?? 0))))) return response.writeHead(400).end("{}");
    const apply = () => {
      for (const { list, name, value } of changes) list[name] = { ...list[name], value: value ?? list[name].default, set: value !== null };
      for (const key of KEYS) key.code_usd_per_month = limitOf(key, "code");
    };
    return change(request, response, apply, () => ({ limits: LIMITS, tokens: TOKENS, changed: null }));
  }
  if (answerVoices(request, response, path, body)) return;
  if (["GET", "PUT"].includes(request.method) && path === "/admin/backends") {
    return request.method === "GET" ? response.end(JSON.stringify(backends.show())) : change(request, response, () => backends.set(JSON.parse(body)), backends.show);
  }
  if (request.method === "GET" && path === "/admin/usage") {
    return response.end(JSON.stringify(usageReport(searchParams)));
  }
  const alone = /^\/admin\/keys\/(\w+)\/limits$/.exec(path);
  if (request.method === "PUT" && alone) {
    const { limits } = JSON.parse(body);
    if (Object.entries(limits).some(([name, value]) => !LIMITS[name] || (value !== null && (value < 0 || value > LIMITS[name].max)))) return response.writeHead(400).end("{}");
    const key = () => { const asked = KEYS.find(({ id }) => id === alone[1]); return asked && first(asked); };
    const apply = () => {
      if (!key()) return 404;
      key().own = Object.fromEntries(Object.entries({ ...key().own, ...limits }).filter(([, value]) => value !== null));
      key().code_usd_per_month = limitOf(key(), "code");
      return undefined;
    };
    return change(request, response, apply, () => ({ id: alone[1] }));
  }
  const longer = /^\/admin\/keys\/(\w+)\/prompt-limit$/.exec(path);
  if (request.method === "PUT" && longer) {
    const { tokens: own } = JSON.parse(body);
    if (own !== null && !(own > TOKENS.prompt.value && own <= TOKENS.prompt.max)) return response.writeHead(400).end("{}");
    const asked = KEYS.find(({ id }) => id === longer[1]);
    const key = asked && first(asked);
    if (!key) return response.writeHead(404).end("{}");
    key.prompt = own ?? undefined;
    return response.end(JSON.stringify({ id: longer[1], prompt_tokens: promptOf(key) }));
  }
  const stop = /^\/admin\/keys\/(\w+)\/state$/.exec(path);
  if (request.method === "POST" && stop) {
    const key = KEYS.find(({ id }) => id === stop[1]);
    if (!key) return response.writeHead(404).end("{}");
    const { state } = JSON.parse(body);
    if (key.state === "off" && state !== "off") return response.writeHead(409).end("{}");
    key.state = state;
    return response.end(JSON.stringify({ id: key.id, name: key.name, state }));
  }
  const sent = sentKey(request.headers);
  const theirs = KEYS.find(({ secret }) => secret !== undefined && secret === sent);
  if (request.method === "GET" && path === "/v1/models") {
    const no = refusal(theirs, theirs?.scopes[0], () => 1);
    return no ? refuse(response, no) : response.end(JSON.stringify({ object: "list", data: theirs.scopes.map((id) => ({ id, object: "model" })) }));
  }
  const [chat, code] = [path.endsWith("/chat/completions"), path === "/v1/messages"];
  if (request.method === "POST" && path === "/v1/messages/count_tokens") return theirs ? response.end(JSON.stringify({ input_tokens: Math.round(body.length / 4) })) : refuse(response, refusal());
  if (request.method !== "POST" || !(chat || code)) return response.writeHead(404).end("{}");
  if (!sent) return response.writeHead(401).end("{}");

  const { model, messages, stream, response_format: format } = JSON.parse(body);
  // A key someone made here. Any other word is the platform's own key, which only asks for JSON.
  if (sent.startsWith(PRACTICE_KEY) || !format?.json_schema) {
    // Claude Code names the model itself, and its keys are for that alone.
    const partner = typeof model === "string" && model.includes("/");
    const asked = code && !partner ? "code" : model;
    if (partner && theirs?.scopes.includes(model) && !offersModel(model)) return refuse(response, { status: 403, message: `${model.slice(0, 60)} isn't offered right now.` });
    const no = chat && asked === "code" ? { status: 403, message: "code is only for Claude Code." } : refusal(theirs, asked, leftOf);
    if (no) return refuse(response, no);
    if (partner && refusesBrought(model)) return refuse(response, { status: 502, message: "The provider doesn't take the key of this backend anymore." });
    const sample = sampleAnswer(code ? path : "chat", { model, stream: stream === true }, body);
    if (partner) {
      countBrought(model, sample.used.in + sample.used.out);
      log.add(theirs, model, sample.used);
    } else count(theirs, asked, sample.used);
    if (sample.stream) response.setHeader("content-type", "text/event-stream");
    return response.end(sample.text);
  }
  const { name, schema } = format.json_schema;
  if (!REPLIES[name]) return response.writeHead(400).end(JSON.stringify({ error: `No made-up reply for ${name}. Add one in stand-in-router.mjs.` }));
  const made = REPLIES[name]({ schema, messages });
  const reply = Object.hasOwn(TROUBLE, model) ? await TROUBLE[model](made, response) : made;
  if (response.writableEnded) return undefined;
  const words = (text) => Math.round(text.length / 4);
  // Claude keeps a marked start of the instructions for 5 minutes. So does this one.
  const marked = (Array.isArray(messages[0].content) ? messages[0].content : []).filter((part) => part.cache_control).map((part) => part.text).join("");
  const cached = marked && Date.now() - (kept.get(marked) ?? 0) < 300_000 ? words(marked) : 0;
  if (marked) kept.set(marked, Date.now());
  const content = JSON.stringify(reply);
  return response.end(
    JSON.stringify({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: words(body), completion_tokens: words(content), prompt_tokens_details: { cached_tokens: cached, cache_write_tokens: marked && !cached ? words(marked) : 0 } } }),
  );
}

/**
 * Starts it, on this computer alone. When another program has the port, it takes a free one. With a file, it
 * remembers its keys, limits and backends the next time.
 */
export async function startPracticeRouter({ port = PRACTICE_PORT, file = null } = {}) {
  load(file);
  const server = createServer(async (request, response) => {
    try {
      await answer(request, response);
      if (request.method !== "GET") trySave(file);
    } catch (error) {
      // It never stops the platform that runs beside it.
      if (!(error instanceof SyntaxError)) console.error(`The practice router: ${error.message}`);
      if (response.writableEnded) return;
      if (!response.headersSent) response.writeHead(error instanceof SyntaxError ? 400 : 500);
      response.end("{}");
    }
  });
  const listen = (at) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(at, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server.address().port);
    });
  });
  const taken = await listen(port).catch((error) => (error.code === "EADDRINUSE" ? listen(0) : Promise.reject(error)));
  return { port: taken, close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".local", "practice-router.json");
  const { port } = await startPracticeRouter({ port: Number(process.env.PORT ?? PRACTICE_PORT), file });
  console.log(`The practice router is on port ${port}, for this computer only. In .dev.vars:\n\n${Object.entries(practiceSettings(port)).map(([name, value]) => `${name}=${value}`).join("\n")}\n`);
}
