// The whole way on the practice router, over HTTP and with a database: a partner puts in a key and picks models, a fellow on
// their team makes a key for them, and it stops when they leave.
import { randomUUID } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { FOR_FELLOW, troublesOf } from "../../lib/ai/brought-trouble";
import { askTicket, changeByOwner, changeByStaff, deleteBrought, deleteBroughtOf, readBrought } from "../../lib/ai/brought-backends";
import { createPartnerKey, loadFellowBackends, lostKeys, stopLostKeys } from "../../lib/ai/brought-keys";
import { readCodeUse } from "../../lib/ai/classroom-router-usage";
import { routerWith } from "../../lib/ai/create-router-key";
import { loadOwnKeys } from "../../lib/ai/own-keys";
import { loadStaffBackends } from "../../lib/ai/partner-backends-staff";
import { loadPartnerModels } from "../../lib/ai/partner-models";
import { linkKey } from "../../lib/ai/router-keys";
import { readKeyUse } from "../../lib/ai/router-usage";
import { setKeyState } from "../../lib/ai/stop-router-key";
import { createNodeClient } from "../../lib/db-node";
import { practiceSettings } from "../local/practice.mjs";
import { startPracticeRouter } from "./stand-in-router.mjs";

const db = createNodeClient(process.env.DATABASE_URL);
const RUN = randomUUID().slice(0, 8);
const SECRET = `made-up-provider-key-${RUN}-last`;
const [pat, quinn, ana, ben, staff] = ["pat", "quinn", "ana", "ben", "staff"].map((name) => `${name}-${RUN}`);
let router, settings, cohortId, teamId, folder, file, next = 0;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "ctp-partner-"));
  file = join(folder, "router.json");
  router = await startPracticeRouter({ port: 0, file });
  settings = practiceSettings(router.port);
  for (const [id, role] of [[pat, "EPL_PARTNER"], [quinn, "EPL_PARTNER"], [ana, "FELLOW"], [ben, "FELLOW"], [staff, "STAFF"]]) await db.user.create({ data: { id, name: id.split("-")[0], email: `${id}@example.test`, role, status: "ACTIVE" } });
  cohortId = (await db.cohort.create({ data: { slug: RUN, name: RUN, memberships: { create: [ana, ben].map((userId) => ({ userId, role: "FELLOW" })) }, partners: { create: { userId: pat } } } })).id;
  const semesterId = (await db.semester.create({ data: { cohortId, slug: RUN, term: "SPRING", startsOn: new Date() } })).id;
  teamId = (await db.team.create({ data: { cohortId, semesterId, track: "WEB_DEV", name: "Owls", members: { create: { userId: ana } } } })).id;
  await db.teamPartner.create({ data: { teamId, userId: pat, cohortId } });
});
beforeEach(async () => {
  await db.backendKey.deleteMany({ where: { OR: [{ userId: { in: [ana, ben] } }, { teamId }] } });
  await db.teamMember.updateMany({ where: { teamId }, data: { leftAt: null } });
});
afterAll(async () => {
  await router?.close();
  rmSync(folder, { recursive: true, force: true });
  await db.backendKey.deleteMany({ where: { OR: [{ userId: { in: [ana, ben] } }, { teamId }] } });
  await db.auditLog.deleteMany({ where: { actorId: { in: [pat, quinn, ana, ben, staff] } } });
  if (cohortId) await db.cohort.delete({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: [pat, quinn, ana, ben, staff] } } });
  await db.$disconnect();
});

const owners = () => routerWith(settings, "CLASSROOM_ROUTER_BROUGHT_TOKEN");
const admins = () => ({ router: routerWith(settings, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), deleter: owners() });
const readAll = () => readBrought(admins().router, null);
const readUse = () => readCodeUse(settings);
const stop = (mostMs) => stopLostKeys(db, { reader: admins().router, stopper: routerWith(settings, "CLASSROOM_ROUTER_PAUSE_TOKEN"), mostMs }, staff);
const make = (userId, backend, models, environment, using = db) => createPartnerKey(using, { maker: routerWith(settings, "CLASSROOM_ROUTER_SCOPES_TOKEN"), stopper: routerWith(settings, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readAll, readUse }, { userId, backend, name: "Project", models, ...(environment ? { team: { id: teamId, environment } } : {}) });
/** What the partner's browser does. */
const upload = ({ upload, ticket }, more = {}, origin = "http://localhost:8787") => fetch(upload, { method: "POST", headers: { origin, authorization: `Bearer ${ticket}`, "content-type": "application/json" }, body: JSON.stringify({ format: "openai", address: "https://api.openai.com/v1", key: SECRET, ...more }) });
async function connect({ ownerId = pat, offer = ["sample-small"], ...more } = {}) {
  const short = `p${RUN}${next++}`;
  const ticket = await askTicket(db, owners(), { ownerId, asked: { action: "create", short, name: "Example partner" } });
  expect(ticket).toMatchObject({ ok: true });
  expect((await upload(ticket, more)).status).toBe(201);
  if (offer.length > 0) expect(await changeByOwner(db, owners(), { ownerId, short, offers: offer.map((model) => ({ name: model, model, limit: null })) })).toEqual({ ok: true });
  return short;
}
const chat = async (key, model) => (await fetch(`${settings.CLASSROOM_ROUTER_URL}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages: [{ role: "user", content: "Hello" }] }) })).status;
const theirs = async (ownerId = pat, readUse = (routerId) => readKeyUse(settings, routerId)) => loadPartnerModels(db, ownerId, () => readBrought(owners(), ownerId), readUse);

it("goes from a partner's key to a fellow's, which stops when they leave the team", async () => {
  const short = await connect({ offer: ["sample-small", "sample-large"] });
  const page = (await theirs()).backends.find((one) => one.short === short);
  expect(page).toMatchObject({ status: "ready", last4: "last", canOffer: ["sample-small", "sample-large", "sample-reasoning", "sample-embedding"], models: [{ model: "sample-small" }, { model: "sample-large" }], fellows: [], used: "Not enough use yet to show" });

  const [offered] = (await loadFellowBackends(db, ana, { readAll, readUse, canMake: true })).filter((one) => one.short === short);
  expect(offered).toMatchObject({ partner: "pat", teams: [{ id: teamId, name: "Owls", whyNot: null }], models: [`${short}/sample-small`, `${short}/sample-large`], whyNot: null });
  const made = await make(ana, short, [`${short}/sample-small`]);
  expect(made).toMatchObject({ ok: true, name: "Project" });
  expect(await chat(made.key, `${short}/sample-small`)).toBe(200);
  // Only the one they picked, and nothing of CTP's.
  for (const model of [`${short}/sample-large`, "generate"]) expect(await chat(made.key, model)).toBe(403);
  expect(await make(ana, short, [`${short}/sample-small`])).toMatchObject({ ok: false, status: 409 });

  const { own, partners } = await loadOwnKeys(db, ana, { readUse, readBackends: async () => ({ state: "off" }), readKeyUse: async () => null, canMake: true, canTurnOff: true });
  expect([own.keys.map(({ name }) => name), partners.map(({ name }) => name)]).toEqual([[], ["Project"]]);
  expect((await theirs()).backends.find((one) => one.short === short).fellows).toEqual([{ name: "ana", since: expect.any(String) }]);

  expect(await stop()).toEqual({ stopped: 0, left: 0 });
  await db.teamMember.updateMany({ where: { teamId, userId: ana }, data: { leftAt: new Date() } });
  expect(await lostKeys(db, (await readAll()).backends)).toMatchObject([{ userId: ana }]);
  // Without time for it, it stays on the list for later.
  expect(await stop(0)).toEqual({ stopped: 0, left: 1 });
  expect(await stop()).toEqual({ stopped: 1, left: 0 });
  expect(await chat(made.key, `${short}/sample-small`)).toBe(401);
  expect(await loadFellowBackends(db, ana, { readAll, readUse, canMake: true })).toEqual([]);
});

it("tells a partner how much was used once five fellows used it this month, and not when five have a key", async () => {
  const short = await connect();
  const made = await make(ana, short, [`${short}/sample-small`]);
  expect(await chat(made.key, `${short}/sample-small`)).toBe(200);
  const { routerId } = await db.backendKey.findFirstOrThrow({ where: { userId: ana, removedAt: null }, select: { routerId: true } });
  const others = [1, 2, 3, 4].map((at) => `other${at}-${RUN}`);
  await db.user.createMany({ data: others.map((id) => ({ id, name: "Other", email: `${id}@example.test`, role: "FELLOW", status: "ACTIVE" })) });
  try {
    await db.backendKey.createMany({ data: others.map((userId) => ({ routerId: `key-${userId}`, backend: `brought:${short}`, userId, fellow: true })) });
    const used = async (readUse) => (await theirs(pat, readUse)).backends.find((one) => one.short === short).used;
    // The practice router knows what Ana's key did, and nothing about the others.
    expect((await readKeyUse(settings, routerId)).requests).toBe(1);
    expect(await used()).toBe("Not enough use yet to show");
    const [today, before] = [new Date().toISOString().slice(0, 10), new Date(Date.now() - 32 * 86_400_000).toISOString().slice(0, 10)];
    const last = (days) => async (id) => ({ requests: 1, tokens: 2, lastDay: days(id) });
    expect(await used(last(() => today))).toBe("Under 1 million tokens");
    expect(await used(last((id) => (id === `key-${others[0]}` ? before : today)))).toBe("Not enough use yet to show");
    expect(await used(async () => null)).toBe("Not enough use yet to show");
    // The total is from after the count.
    const said = [];
    const mine = await readBrought(owners(), pat);
    const readMine = async () => (said.push("total"), { ...mine, backends: mine.backends.map((one) => ({ ...one, used: said.includes("count") ? 7_000_000 : 1 })) });
    const page = await loadPartnerModels(db, pat, readMine, async () => (said.push("count"), { requests: 1, tokens: 2, lastDay: today }));
    expect(page.backends.find((one) => one.short === short).used).toBe("About 7 million tokens");
    expect(said.at(-1)).toBe("total");
  } finally {
    await db.backendKey.deleteMany({ where: { userId: { in: others } } });
    await db.user.deleteMany({ where: { id: { in: others } } });
  }
});

it("gives a team keys for its site, which stay when someone leaves and stop when the partner does", async () => {
  const short = await connect();
  const model = `${short}/sample-small`;
  expect(await make(ben, short, [model], "STAGING")).toMatchObject({ ok: false, status: 404 });
  const made = [];
  for (const environment of ["STAGING", "PRODUCTION", "PRODUCTION"]) made.push(await make(ana, short, [model], environment));
  expect(made).toMatchObject([{ ok: true }, { ok: true }, { ok: true }]);
  // One that works and one to change to, for each.
  expect(await make(ana, short, [model], "PRODUCTION")).toMatchObject({ ok: false, status: 409 });
  // Their own is apart from the team's.
  expect(await make(ana, short, [model])).toMatchObject({ ok: true });
  const page = (await theirs()).backends.find((one) => one.short === short);
  expect(page).toMatchObject({ teams: [{ name: "Owls" }], fellows: [{ name: "ana" }] });
  const { teams } = await loadOwnKeys(db, ana, { readUse, readBackends: async () => ({ state: "off" }), readKeyUse: async () => null, canMake: true, canTurnOff: true });
  expect(teams[0].keys.filter(({ models }) => models.includes(model))).toMatchObject([{ owner: "PARTNER", environment: "STAGING" }, { owner: "PARTNER" }, { owner: "PARTNER" }]);
  expect(teams[0].limits).toEqual([]);

  await db.teamMember.updateMany({ where: { teamId, userId: ana }, data: { leftAt: new Date() } });
  expect(await stop()).toEqual({ stopped: 1, left: 0 });
  expect(await chat(made[0].key, model)).toBe(200);
  await db.teamPartner.deleteMany({ where: { teamId } });
  try {
    expect(await stop()).toEqual({ stopped: 3, left: 0 });
    for (const { key } of made) expect(await chat(key, model)).toBe(401);
  } finally {
    await db.teamPartner.create({ data: { teamId, userId: pat, cohortId } });
  }
});

it("gives a team no new key while one of theirs for that backend is paused, wherever it's hosted", async () => {
  const short = await connect();
  const other = await connect();
  const model = `${short}/sample-small`;
  expect(await make(ana, short, [model], "PRODUCTION")).toMatchObject({ ok: true });
  const { routerId } = await db.backendKey.findFirstOrThrow({ where: { teamId }, select: { routerId: true } });
  const change = (state) => setKeyState(db, routerWith(settings, "CLASSROOM_ROUTER_PAUSE_TOKEN"), { actorId: staff, routerId, state });
  const whyNot = async () => (await loadFellowBackends(db, ana, { readAll, readUse, canMake: true })).find((one) => one.short === short).teams[0].whyNot;
  expect(await whyNot()).toBeNull();
  expect(await change("paused")).toEqual({ ok: true });
  for (const environment of ["STAGING", "PRODUCTION"]) expect(await make(ana, short, [model], environment)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("paused") });
  expect(await whyNot()).toContain("paused");
  // Another backend of the partner has nothing to do with it.
  expect(await make(ana, other, [`${other}/sample-small`], "STAGING")).toMatchObject({ ok: true });
  expect(await change("active")).toEqual({ ok: true });
  expect(await make(ana, short, [model], "STAGING")).toMatchObject({ ok: true });
});

it("gives a fellow who isn't on the partner's team nothing", async () => {
  const short = await connect();
  expect(await loadFellowBackends(db, ben, { readAll, readUse, canMake: true })).toEqual([]);
  expect(await make(ben, short, [`${short}/sample-small`])).toMatchObject({ ok: false, status: 404 });
  // On the team, but this backend is another partner's.
  const other = await connect({ ownerId: quinn });
  expect(await make(ana, other, [`${other}/sample-small`])).toMatchObject({ ok: false, status: 404 });
});

it("only makes a key for a model that's offered now, and makes three a month", async () => {
  const short = await connect();
  expect(await make(ana, short, [`${short}/sample-large`])).toMatchObject({ ok: false, status: 409 });
  for (let at = 0; at < 3; at++) {
    const made = await make(ana, short, [`${short}/sample-small`]);
    expect(made).toMatchObject({ ok: true });
    await db.teamMember.updateMany({ where: { teamId, userId: ana }, data: { leftAt: new Date() } });
    await stop();
    await db.teamMember.updateMany({ where: { teamId, userId: ana }, data: { leftAt: null } });
  }
  expect(await make(ana, short, [`${short}/sample-small`])).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("3 keys") });
});

it("keeps one partner's backend from another partner", async () => {
  const short = await connect();
  expect((await theirs(quinn)).backends.some((one) => one.short === short)).toBe(false);
  expect(await changeByOwner(db, owners(), { ownerId: quinn, short, offers: [] })).toMatchObject({ ok: false, status: 404 });
  expect(await deleteBrought(db, owners(), { ownerId: quinn, short })).toMatchObject({ ok: false, status: 404 });
  expect(await askTicket(db, owners(), { ownerId: quinn, asked: { action: "replace", short } })).toMatchObject({ ok: false, status: 404 });
  expect(await askTicket(db, owners(), { ownerId: quinn, asked: { action: "create", short, name: "Mine" } })).toMatchObject({ ok: false, status: 409 });
  // Both asked for the same short name before either had it.
  const same = `s${RUN}`;
  const [first, second] = [await askTicket(db, owners(), { ownerId: pat, asked: { action: "create", short: same, name: "First" } }), await askTicket(db, owners(), { ownerId: quinn, asked: { action: "create", short: same, name: "Second" } })];
  expect([(await upload(first)).status, (await upload(second)).status]).toEqual([201, 409]);
});

it("waits for an Admin when the address is one we don't know", async () => {
  const other = await connect();
  const short = await connect({ address: "https://llm.example.com/v1" });
  const status = async () => (await theirs()).backends.find((one) => one.short === short).status;
  const change = (asked) => changeByStaff(db, admins(), { actorId: staff, asked: { short, ...asked } });
  expect(await status()).toBe("needs_approval");
  expect(await make(ana, short, [`${short}/sample-small`])).toMatchObject({ ok: false, status: 404 });
  const { setup } = (await readAll()).backends.find((one) => one.short === short);
  for (const seen of [{ host: "other.example.com", setup }, { host: "llm.example.com", setup: "another" }]) expect(await change({ do: "approve", ...seen })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "approve", host: "llm.example.com", setup })).toEqual({ ok: true });
  expect(await status()).toBe("ready");
  const { key } = await make(ana, short, [`${short}/sample-small`]);
  expect(await change({ do: "state", on: false, note: "Too much use" })).toEqual({ ok: true });
  expect([await status(), await chat(key, `${short}/sample-small`)]).toEqual(["off", 403]);

  // Its owner can't bring it back another way: not by deleting it, with a new one, or with another key.
  expect(await deleteBrought(db, owners(), { ownerId: pat, short })).toMatchObject({ ok: false, status: 409 });
  for (const asked of [{ action: "create", short: `n${RUN}`, name: "Again" }, { action: "replace", short }, { action: "replace", short: other }]) expect(await askTicket(db, owners(), { ownerId: pat, asked })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "delete", note: "Agreed with them" })).toEqual({ ok: true });
  expect(await askTicket(db, owners(), { ownerId: pat, asked: { action: "replace", short: other } })).toMatchObject({ ok: true });
});

it("only takes and approves an ordinary address", async () => {
  const short = await connect({ address: "https://llm.example.com/v1" });
  const ticket = await askTicket(db, owners(), { ownerId: pat, asked: { action: "replace", short } });
  for (const address of ["https://name:word@llm.example.com/v1", "https://name@llm.example.com/v1", "https://llm.example.com/v1?a=1", "http://llm.example.com/v1"]) expect((await upload(ticket, { address })).status).toBe(400);
  // Also when a router has one all the same.
  const odd = async (...asked) => {
    const response = await fetch(...asked);
    return new Response((await response.text()).replaceAll("https://llm.example.com/v1", "https://name:word@llm.example.com/v1"), response);
  };
  const shown = (await readBrought(admins().router, null, odd)).backends.find((one) => one.short === short);
  expect(shown).toMatchObject({ address: null, host: "llm.example.com", setup: null });
  const { setup } = (await readAll()).backends.find((one) => one.short === short);
  expect(await changeByStaff(db, admins(), { actorId: staff, asked: { do: "approve", short, host: "llm.example.com", setup } }, odd)).toMatchObject({ ok: false, status: 409 });
});

it("asks for an approval again after another address or another extra value, and not after another key", async () => {
  const address = "https://llm.example.com/v1";
  const extras = { headers: { "X-Team": "made-up-value-1" }, query: { "api-version": "1" } };
  const short = await connect({ address, ...extras });
  const now = async () => (await readAll()).backends.find((one) => one.short === short);
  const approve = async ({ host, setup }) => changeByStaff(db, admins(), { actorId: staff, asked: { do: "approve", short, host, setup } });
  const again = async (more) => (await upload(await askTicket(db, owners(), { ownerId: pat, asked: { action: "replace", short } }), { address, ...extras, ...more })).status;
  const first = await now();
  expect(first).toMatchObject({ status: "needs_approval", extras: { headers: ["x-team"], query: ["api-version"] } });
  expect(JSON.stringify(first)).not.toContain("made-up-value-1");
  expect(await approve(first)).toEqual({ ok: true });
  expect(await again({ key: "made-up-provider-key-new5" })).toBe(200);
  expect(await now()).toMatchObject({ status: "ready", last4: "new5", setup: first.setup });
  for (const more of [{ address: "https://llm.example.com/v2" }, { headers: { "X-Team": "made-up-value-2" } }, { query: {} }]) {
    expect(await again(more)).toBe(200);
    expect(await now()).toMatchObject({ status: "needs_approval" });
    expect((await loadFellowBackends(db, ana, { readAll, readUse, canMake: true })).map((one) => one.short)).not.toContain(short);
    // What they saw before isn't it anymore.
    expect(await approve(first)).toMatchObject({ ok: false, status: 409 });
    expect(await approve(await now())).toEqual({ ok: true });
  }
  // The router keeps an address without the / behind it, so that's no other one.
  const last = await now();
  expect(await again({ query: {}, address: `${address}/` })).toBe(200);
  expect(await now()).toMatchObject({ status: "ready", address, setup: last.setup });
  expect(await again({ key: "short" })).toBe(400);
  expect(await again({ headers: { "made-up-provider-key-new6": "1" }, key: "made-up-provider-key-new6" })).toBe(400);
});

it("opens no page for a key while the router can't take one", async () => {
  const asked = { ownerId: pat, asked: { action: "create", short: `r${RUN}`, name: "Later" } };
  const none = { ok: false, status: 503, message: expect.stringContaining("can't take keys from partners yet") };
  expect(await askTicket(db, owners(), asked, async () => Response.json({ backends: [], ready: false }))).toMatchObject(none);
  // It was ready a moment ago.
  expect(await askTicket(db, owners(), asked, async (_url, init) => (init.method === "POST" ? Response.json({ error: { message: "ROUTER_HOSTS" } }, { status: 503 }) : Response.json({ backends: [], ready: true })))).toMatchObject(none);
});

it("lets an Admin take a model away and set limits, and delete it only once its owner left", async () => {
  const short = await connect({ offer: ["sample-small", "sample-large"] });
  const change = (asked) => changeByStaff(db, admins(), { actorId: staff, asked: { short, note: "Because", ...asked } });
  expect(await changeByOwner(db, owners(), { ownerId: pat, short, limits: { all: 9_000, key: 90 } })).toEqual({ ok: true });
  expect(await change({ do: "remove_model", model: "sample-large" })).toEqual({ ok: true });
  expect(await change({ do: "limits", all: 5_000, key: null })).toEqual({ ok: true });
  const seen = async () => (await loadStaffBackends(db, await readAll())).backends.find((one) => one.short === short);
  expect(await seen()).toMatchObject({ owner: "pat", ownerLeft: false, limit: 5_000, keyLimit: null, ownerLimit: 9_000, ownerKeyLimit: 90, models: [{ name: "sample-small" }] });
  expect(await change({ do: "delete" })).toMatchObject({ ok: false, status: 409 });
  await db.user.update({ where: { id: pat }, data: { role: "ALUMNI" } });
  try {
    expect(await seen()).toMatchObject({ ownerLeft: true });
    expect(await change({ do: "delete" })).toEqual({ ok: true });
    expect(await seen()).toBeUndefined();
  } finally {
    await db.user.update({ where: { id: pat }, data: { role: "EPL_PARTNER" } });
    // The limits it had would hold up the next ones.
    await db.auditLog.deleteMany({ where: { actorId: staff } });
  }
});

it("gives a new backend no models until an Admin sets its limits, when another one had some", async () => {
  const change = (short, asked) => changeByStaff(db, admins(), { actorId: staff, asked: { short, note: "Because", ...asked } });
  const pick = (short) => changeByOwner(db, owners(), { ownerId: quinn, short, offers: [{ name: "sample-small", model: "sample-small", limit: null }] });
  const waits = async (short) => (await loadStaffBackends(db, await readAll())).backends.find((one) => one.short === short).waits;
  const [first, early] = [await connect({ ownerId: quinn }), await connect({ ownerId: quinn, offer: [] })];
  expect(await waits(early)).toBe(false);
  expect(await change(first, { do: "limits", all: 5_000, key: null })).toEqual({ ok: true });
  // Also after the first one is deleted, and for one that was there before the limits.
  expect(await deleteBrought(db, owners(), { ownerId: quinn, short: first })).toEqual({ ok: true });
  const late = await connect({ ownerId: quinn, offer: [] });
  for (const short of [early, late]) expect([await waits(short), await pick(short)]).toEqual([true, expect.objectContaining({ ok: false, status: 409 })]);
  expect(await change(late, { do: "limits", all: null, key: null })).toEqual({ ok: true });
  expect([await waits(late), await pick(late)]).toEqual([false, { ok: true }]);
  // A key that went in just before CTP turned another one off.
  expect(await change(early, { do: "limits", all: 5_000, key: null })).toEqual({ ok: true });
  expect(await change(late, { do: "state", on: false })).toEqual({ ok: true });
  expect(await pick(early)).toMatchObject({ ok: false, status: 409 });
  expect(await change(late, { do: "state", on: true })).toEqual({ ok: true });
  expect(await pick(early)).toEqual({ ok: true });
  await db.auditLog.deleteMany({ where: { actorId: staff } });
});

it("also waits for limits that nobody wrote down what came of", async () => {
  const [first, late] = [await connect({ ownerId: quinn }), await connect({ ownerId: quinn, offer: [] })];
  const waits = async () => (await loadStaffBackends(db, await readAll())).backends.find((one) => one.short === late).waits;
  const set = (all) => changeByStaff(db, admins(), { actorId: staff, asked: { do: "limits", short: first, all, key: null, note: "Because" } });
  expect(await set(5_000)).toEqual({ ok: true });
  // The second entry is written after the router did it, and that can fail.
  await db.auditLog.deleteMany({ where: { actorId: staff, targetId: first, action: "partner_backend.changed" } });
  expect(await waits()).toBe(true);
  expect(await changeByOwner(db, owners(), { ownerId: quinn, short: late, offers: [{ name: "sample-small", model: "sample-small", limit: null }] })).toMatchObject({ ok: false, status: 409 });
  // A later request that was refused says nothing about this one.
  const entry = (action, metadata = {}) => db.auditLog.create({ data: { actorId: staff, action, targetType: "partner_backend", targetId: first, metadata: { limit: 9_000, keyLimit: null, ...metadata } }, select: { id: true } });
  await entry("partner_backend.change_refused", { asked: (await entry("partner_backend.change_asked")).id });
  expect(await waits()).toBe(true);
  // Until it's saved again.
  expect(await set(null)).toEqual({ ok: true });
  expect(await waits()).toBe(false);
  await db.auditLog.deleteMany({ where: { actorId: staff } });
});

it("makes one key when two requests come at the same time", async () => {
  const short = await connect();
  const scope = `${short}/sample-small`;
  // The other one is done between our two looks at which keys they have.
  let other;
  const keys = new Proxy(db.routerKey, { get: (target, name) => (name === "findMany" ? async (asked) => { other ??= await make(ana, short, [scope]); return target.findMany(asked); } : target[name]) });
  const slow = new Proxy(db, { get: (target, name) => { if (name === "routerKey") return keys; const value = target[name]; return typeof value === "function" ? value.bind(target) : value; } });
  expect(await make(ana, short, [scope], undefined, slow)).toMatchObject({ ok: false, status: 409 });
  expect(other).toMatchObject({ ok: true });
});

it("never gives someone a key that was for a partner's backend, also after it was taken off its fellow", async () => {
  const short = await connect();
  expect(await make(ana, short, [`${short}/sample-small`])).toMatchObject({ ok: true });
  const { routerId } = await db.backendKey.findFirstOrThrow({ where: { userId: ana, removedAt: null }, select: { routerId: true } });
  const give = (userId) => linkKey(db, { actorId: staff, routerId, kind: "MODELS", userId });
  expect(await give(ben)).toMatchObject({ ok: false, status: 409 });
  expect(await give(null)).toMatchObject({ ok: true });
  expect(await give(ben)).toMatchObject({ ok: false, status: 409 });
  // A new key that's nobody's looks like one that's still being made, and that would hold up the next one.
  await db.auditLog.deleteMany({ where: { actorId: ana } });
});

it("deletes every key of a partner whose account closes, also one that's off", async () => {
  const short = await connect({ ownerId: quinn });
  expect(await changeByStaff(db, admins(), { actorId: staff, asked: { do: "state", short, on: false, note: "Because" } })).toEqual({ ok: true });
  await deleteBroughtOf(db, owners(), { actorId: staff, ownerId: quinn });
  expect((await theirs(quinn)).backends).toEqual([]);
  expect((await readAll()).backends.find((one) => one.short === short)).toMatchObject({ status: "deleted" });
});

it("puts in another key, and says why one isn't taken", async () => {
  const short = await connect();
  const ticket = await askTicket(db, owners(), { ownerId: pat, asked: { action: "replace", short } });
  expect((await upload(ticket, { key: "made-up-wrong-key" })).status).toBe(422);
  expect((await upload(ticket, { address: "https://%zz" })).status).toBe(400);
  expect((await upload(ticket, { key: "made-up-provider-key-new4" }, "https://evil.example")).status).toBe(403);
  expect((await upload(ticket, { key: "made-up-provider-key-new4" })).status).toBe(200);
  // Once.
  expect((await upload(ticket)).status).toBe(401);
  expect((await theirs()).backends.find((one) => one.short === short)).toMatchObject({ last4: "new4", models: [{ model: "sample-small" }] });
});

it("warns the partner, staff and the fellow when a backend stops working, and not after it's fixed", async () => {
  const short = await connect({ key: "made-up-expired-key" });
  const model = `${short}/sample-small`;
  const seen = async () => {
    const all = await readAll();
    const canMake = { readAll: async () => all, readUse, canMake: true };
    const own = (await readBrought(owners(), pat)).backends;
    const fellow = (await loadFellowBackends(db, ana, canMake)).find((one) => one.short === short);
    const pick = (troubles) => troubles.filter((one) => one.short === short).map(({ kind }) => kind);
    return { owner: pick(troublesOf(own)), staff: pick((await loadStaffBackends(db, all)).troubles), fellow: fellow.trouble, whyNot: fellow.whyNot };
  };
  const { key } = await make(ana, short, [model]);
  expect(await seen()).toMatchObject({ owner: [], staff: [], fellow: null });
  expect(await chat(key, model)).toBe(502);
  expect(await seen()).toMatchObject({ owner: ["key"], staff: ["key"], fellow: FOR_FELLOW.key });

  const ticket = await askTicket(db, owners(), { ownerId: pat, asked: { action: "replace", short } });
  expect((await upload(ticket)).status).toBe(200);
  expect(await chat(key, model)).toBe(200);
  expect(await seen()).toMatchObject({ owner: [], staff: [], fellow: null });

  expect(await changeByStaff(db, admins(), { actorId: staff, asked: { do: "state", short, on: false, note: "Checking this" } })).toEqual({ ok: true });
  expect(await seen()).toMatchObject({ owner: ["off"], staff: ["off"], fellow: null, whyNot: FOR_FELLOW.off });
  expect(await changeByStaff(db, admins(), { actorId: staff, asked: { do: "state", short, on: true } })).toEqual({ ok: true });
});

it("never has the partner's key: not in the database, the lists or the practice router's file", async () => {
  await connect();
  const log = await db.auditLog.findMany({ where: { actorId: pat } });
  expect(log.map(({ action }) => action)).toEqual(expect.arrayContaining(["partner_backend.key_asked", "partner_backend.key_opened", "partner_backend.changed"]));
  const all = JSON.stringify([log, await theirs(), await readAll()]) + readFileSync(file, "utf8");
  expect(all).not.toContain(SECRET);
  expect(JSON.stringify(log)).not.toContain("bt_");
});
