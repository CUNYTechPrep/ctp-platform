// The made-up router's part for the AI keys that EPL partners connect themselves (stand-in-router.mjs). It asks no provider: each
// address gets a made-up list of models. Of a key it keeps the last four characters, like the real one shows. Never deployed.

import { createHash, randomBytes } from "node:crypto";

const HOUR = 3_600_000;
const KNOWN = { "https://api.anthropic.com": "anthropic", "https://api.openai.com/v1": "openai", "https://openrouter.ai/api/v1": "openai" };
const MODELS = {
  anthropic: ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"],
  openai: ["sample-small", "sample-large", "sample-reasoning", "sample-embedding"],
  // Long enough to search in.
  "https://openrouter.ai/api/v1": Array.from({ length: 60 }, (_, at) => `sample-maker-${1 + (at % 6)}/model-${at + 1}`),
};
/** The platform's own pages on this computer. */
const FROM = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** What goes along with each request, by name for the lists, and as a hash of all of it to see a change. The values themselves aren't kept. */
function extrasOf({ headers = {}, query = {} }) {
  const pairs = [Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]), Object.entries(query)].map((list) => list.map((pair) => JSON.stringify(pair)).sort());
  return { headers: Object.keys(headers).map((name) => name.toLowerCase()).sort(), query: Object.keys(query).sort(), all: createHash("sha256").update(JSON.stringify(pairs)).digest("hex") };
}
/** Like the real one: { address }, the way it's kept, or { problem }. */
function readAddress(text, format) {
  const url = typeof text === "string" && URL.canParse(text.trim()) ? new URL(text.trim()) : null;
  if (url?.protocol !== "https:") return { problem: "The address must start with https://" };
  if (url.username || url.password) return { problem: "The address can't have a user name or a password in it" };
  if (url.search || url.hash) return { problem: "The address can't have a ? or a # in it. Send what comes after a ? in query" };
  const path = url.pathname.replace(/\/+$/, "");
  return { address: url.origin + (format === "anthropic" ? path.replace(/\/v1$/, "") : path) };
}
const SHORT = /^[a-z][a-z0-9-]{1,19}$/;

let kept = [];
const tickets = new Map();
const statusOf = (one) => (one.deleted ? "deleted" : one.off ? "off" : !one.approved ? "needs_approval" : one.offers.length === 0 ? "no_models" : "ready");

export const broughtNow = () => kept;
export const startBrought = (saved) => void (kept = Array.isArray(saved) ? saved : []);
/** Whether a key can use this model now. */
export const offersModel = (scope) => kept.some((one) => statusOf(one) === "ready" && one.offers.some(({ name }) => `${one.short}/${name}` === scope));
export function countBrought(scope, tokens) {
  const one = kept.find(({ short }) => scope.startsWith(`${short}/`));
  if (one) one.used += tokens;
}
/** A connected key with "expired" in it is refused when someone uses it, like one that was deleted at the provider. */
export function refusesBrought(scope) {
  const one = kept.find(({ short }) => scope.startsWith(`${short}/`));
  if (!one?.expires) return false;
  one.refused ??= new Date().toISOString();
  return true;
}

const show = (one, keys) => ({
  id: `brought:${one.short}`, short: one.short, name: one.name, owner: one.owner, owner_kind: one.owner_kind, status: statusOf(one), format: one.format, address: one.deleted ? null : one.address, host: new URL(one.address).hostname, headers: one.headers ?? [], query: one.query ?? [], setup: one.setup ?? "first", last4: one.last4, added: one.added,
  offers: one.offers.map((offer) => { const scope = `${one.short}/${offer.name}`; return { context: null, output: null, limit: null, ...offer, scope, used: 0, keys_total: 0, keys: keys.filter((key) => key.scopes.includes(scope)).map(({ id }) => id) }; }),
  can_offer: one.found, unit: "tokens", period: "month", limit: one.limit, owner_limit: one.owner_limit, key_limit: one.key_limit, owner_key_limit: one.owner_key_limit, used: one.used, last_check: { at: one.refused ?? one.added, works: !one.refused }, warnings: [], created: one.added, deleted: one.deleted ?? null, master: 1,
});

/** Answers everything on /admin/brought, and the owner's browser at /brought-key. False for any other request. */
export function answerBrought(request, response, { path, searchParams, body, keys }) {
  const answer = (status, value) => (response.writeHead(status).end(JSON.stringify(value)), true);
  const refuse = (status, message, code) => answer(status, { error: { message, ...(code ? { code } : {}) } });
  if (path === "/brought-key") {
    const from = request.headers.origin;
    if (!FROM.test(from ?? "")) return refuse(403, "This only works from the platform's own pages.");
    response.setHeader("vary", "origin");
    response.setHeader("access-control-allow-origin", from);
    response.setHeader("access-control-allow-methods", "POST");
    response.setHeader("access-control-allow-headers", "authorization, content-type");
    if (request.method === "OPTIONS") return response.writeHead(204).end(), true;
    if (request.method !== "POST") return refuse(405, "use POST");
    const id = request.headers.authorization?.replace("Bearer ", "");
    const ticket = tickets.get(id);
    if (!ticket || ticket.until < Date.now()) return refuse(401, "This ticket was used, has expired, or had too many tries. Get a new one.");
    const sent = JSON.parse(body);
    const { format, key, test_model: test } = sent;
    if (!["anthropic", "openai"].includes(format) || typeof key !== "string") return refuse(400, "Send format, address and key.");
    const { address, problem } = readAddress(sent.address, format);
    if (problem) return refuse(400, problem);
    if (KNOWN[address] && KNOWN[address] !== format) return refuse(400, `For this address, use the format ${KNOWN[address]}`);
    const extras = extrasOf(sent);
    if (key.length < 16) return refuse(400, "key must be 16 to 1,000 letters, digits and signs, without spaces");
    if ([address, ...extras.headers, ...extras.query].some((text) => text.toLowerCase().includes(key.toLowerCase()))) return refuse(400, "The address can't have the key in it");
    let one = kept.find(({ short }) => short === ticket.short);
    // Something can have changed since they got the ticket.
    if (ticket.action === "create" ? one : !one || one.deleted || one.owner !== ticket.owner) return refuse(409, "This backend changed since you opened the page. Reload it.");
    // The way to see what a refused key looks like.
    if (/wrong/i.test(key)) return refuse(422, "The provider doesn't take this key.", "key_refused");
    tickets.delete(id);
    const isNew = !one;
    if (isNew) kept.push((one = { short: ticket.short, name: ticket.name, owner: ticket.owner, owner_kind: ticket.owner_kind, offers: [], limit: null, owner_limit: null, key_limit: 5_000_000, owner_key_limit: null, used: 0 }));
    // An approval is for one address with what goes along. Another key changes nothing about it.
    const same = one.address === address && one.all === extras.all;
    Object.assign(one, { format, address, last4: key.slice(-4), expires: /expired/i.test(key), refused: null, added: new Date().toISOString(), ...extras, setup: same ? one.setup : randomBytes(8).toString("hex"), approved: Boolean(KNOWN[address]) || (same && one.approved), found: [...new Set([...(test ? [test] : []), ...(MODELS[address] ?? MODELS[format])])] });
    return answer(isNew ? 201 : 200, { id: `brought:${one.short}`, status: statusOf(one), host: new URL(address).hostname, last4: one.last4, can_offer: one.found });
  }
  const [, name, what] = /^\/admin\/brought(?:\/([a-z0-9-]+)(?:\/(state|approve))?)?$/.exec(path) ?? [];
  if (!path.startsWith("/admin/brought")) return false;
  const owner = searchParams.get("owner");
  if (request.method === "GET" && !name) return answer(200, { backends: kept.filter((one) => owner === null || one.owner === owner).map((one) => show(one, keys)), ready: true, most: { owner: 5, all: 50 } });
  if (request.method === "POST" && name === "tickets") {
    const asked = JSON.parse(body);
    const there = kept.find(({ short }) => short === asked.short);
    if (!SHORT.test(asked.short ?? "") || !asked.owner) return refuse(400, "short must be 2 to 20 small letters, digits and -");
    if (asked.action === "create" && there) return refuse(409, "This short name is taken, or was used before. Pick another one.");
    if (asked.action === "replace" && (!there || there.deleted || there.owner !== asked.owner)) return refuse(404, "There's no such backend.");
    const ticket = `bt_${randomBytes(32).toString("hex")}`;
    tickets.set(ticket, { ...asked, until: Date.now() + HOUR / 6 });
    return answer(201, { ticket, expires: new Date(Date.now() + HOUR / 6).toISOString(), upload: "/brought-key", id: `brought:${asked.short}` });
  }
  const one = kept.find(({ short, deleted }) => short === name && !deleted);
  const asked = request.method === "DELETE" ? { owner } : JSON.parse(body || "{}");
  if (!one || (asked.owner && asked.owner !== one.owner)) return refuse(one ? 403 : 404, "There's no such backend.");
  if (request.method === "DELETE") {
    Object.assign(one, { deleted: new Date().toISOString(), offers: [], found: [] });
    return answer(200, { id: `brought:${name}`, deleted: true, key_deleted: true });
  }
  if (what === "state") one.off = asked.state === "off";
  else if (what === "approve") {
    if (typeof asked.host !== "string" || typeof asked.setup !== "string") return refuse(400, "host and setup must be the ones to approve, as in the list");
    if (asked.host !== new URL(one.address).hostname || asked.setup !== (one.setup ?? "first")) return refuse(409, "This backend's address, headers or query changed. Look at it again before you approve it.");
    one.approved = true;
  } else for (const part of ["name", "offers", "limit", "owner_limit", "key_limit", "owner_key_limit"]) if (asked[part] !== undefined) one[part] = asked[part];
  return answer(200, { id: `brought:${name}`, status: statusOf(one) });
}
