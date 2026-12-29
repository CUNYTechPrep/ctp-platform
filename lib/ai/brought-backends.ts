// Asks CTP's classroom router about the backends that partners bring, and changes them (docs/ai.md). Server only. The routes
// check who's asking, and an owner's id always comes from the session. A partner's AI key never comes here.

import { z } from "zod";

import { auditNoteSchema } from "../admin/audit-note";
import type { Db } from "../auth/store";
import { isPartner } from "../cohorts/partners";
import { logError } from "../observability/log";
import { addressProblem, backendNameSchema, BROUGHT, isBroughtModel, newShortSchema, offersSchema, shortSchema, STATUSES, tokensSchema, type BroughtStatus, type Extras, type Format } from "./brought";
import type { Router } from "./create-router-key";
import { ask, makeChange, nextToKeys, type Change, type Refused, type SaveResult } from "./router-change";

const TIMEOUT_MS = 5_000;
const amount = z.number().nonnegative();
const offered = z.object({ scope: z.string().refine(isBroughtModel), name: z.string(), model: z.string(), context: amount.nullish(), output: amount.nullish(), limit: amount.nullish(), keys: z.array(z.string()).catch([]) });
const backendSchema = z.object({
  id: z.string().startsWith(BROUGHT),
  short: shortSchema,
  name: z.string(),
  owner: z.string(),
  owner_kind: z.enum(["partner", "staff"]),
  status: z.enum(STATUSES),
  format: z.enum(["anthropic", "openai"]),
  address: z.string().nullable(),
  host: z.string(),
  // An older router has none of these three, and then nobody can approve anything.
  headers: z.array(z.string()).nullish(),
  query: z.array(z.string()).nullish(),
  setup: z.string().min(1).nullish(),
  last4: z.string().max(4),
  offers: z.array(offered),
  can_offer: z.array(z.string()).catch([]),
  limit: amount.nullable(),
  owner_limit: amount.nullable(),
  key_limit: amount.nullable(),
  owner_key_limit: amount.nullable(),
  used: amount,
  // Only a refusal of the key itself counts as not working. A router that doesn't say is fine too.
  last_check: z.object({ at: z.string().datetime().nullable(), works: z.boolean().nullable() }).nullable().catch(null),
  warnings: z.array(z.unknown()).catch([]),
});
const listSchema = z.object({ backends: z.array(backendSchema), ready: z.boolean() });

export type BroughtOffer = { scope: string; name: string; model: string; context: number | null; output: number | null; limit: number | null; /** The router's ids of the keys that have it. */ keys: string[] };
export type BroughtBackend = {
  id: string;
  short: string;
  name: string;
  owner: string;
  ownerKind: "partner" | "staff";
  status: BroughtStatus;
  format: Format;
  /** Null when it's deleted, and for one that nobody should see or approve. */
  address: string | null;
  host: string;
  /** What goes along with each request, by name. */
  extras: Extras;
  /** Which address and extras these are. An approval is for one of them. Null when the router doesn't say, so what goes along isn't known either. */
  setup: string | null;
  last4: string;
  offers: BroughtOffer[];
  /** What the endpoint itself says it has. */
  canOffer: string[];
  /** Tokens a month, set by staff. */
  limit: number | null;
  ownerLimit: number | null;
  /** For each key on each model. */
  keyLimit: number | null;
  ownerKeyLimit: number | null;
  used: number;
  /** What the provider said about the key last: it refused it, or took it. */
  lastCheck: { at: string | null; works: boolean | null } | null;
  /** All keys together could use more than there is. Every request still stops at the limit. */
  over: boolean;
};
/** "off" is without the token, or on a router that doesn't have them yet. */
export type Brought = { state: "off" } | { state: "unavailable" } | { state: "ok"; backends: BroughtBackend[]; /** The router can take a new key. */ ready: boolean };

const toBrought = (answer: unknown): Extract<Brought, { state: "ok" }> => {
  const { backends, ready } = listSchema.parse(answer);
  const shown = (address: string | null) => (address !== null && addressProblem(address) === null ? address : null);
  return {
    state: "ok",
    ready,
    backends: backends.map(({ owner_kind: ownerKind, can_offer: canOffer, owner_limit: ownerLimit, key_limit: keyLimit, owner_key_limit: ownerKeyLimit, last_check: lastCheck, warnings, offers, headers, query, setup, address, ...rest }) => ({ ...rest, address: shown(address), extras: { headers: headers ?? [], query: query ?? [] }, setup: headers && query && setup && shown(address) ? setup : null, ownerKind, canOffer, ownerLimit, keyLimit, ownerKeyLimit, lastCheck, over: warnings.length > 0, offers: offers.map(({ context = null, output = null, limit = null, ...offer }) => ({ ...offer, context, output, limit })) })),
  };
};

/** One owner's, or with the token of staff and no owner, all of them. */
export async function readBrought(router: Router | null, owner: string | null, fetcher: typeof fetch = fetch): Promise<Brought> {
  const address = nextToKeys(router, "brought");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, owner === null ? address : `${address}?owner=${encodeURIComponent(owner)}`, TIMEOUT_MS, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if ([401, 403, 404].includes(response.status)) return { state: "off" };
      throw new Error("no answer");
    }
    const all = toBrought(await response.json());
    // Whatever the router sent, nobody gets one of somebody else's.
    return owner === null ? all : { ...all, backends: all.backends.filter((backend) => backend.owner === owner) };
  } catch {
    logError("router.brought.no_answer");
    return { state: "unavailable" };
  }
}

const no = <Status extends 404 | 409 | 422 | 503>(status: Status, message: string) => ({ ok: false, status, message }) as const;
export const NOT_CONNECTED = no(503, "The classroom router can't take keys from partners yet.");
const NO_ANSWER = no(503, "The classroom router isn't answering, so nothing changed. Try again in a minute.");
const GONE = no(404, "There's no such backend. Reload the page to see the ones you have.");
const NOT_TAKEN = "The classroom router didn't take this. Nothing changed.";

const LOOK_AGAIN = "The address, or what goes along with it, changed since you opened this page. Look at it again before you approve it.";
const ONE_IS_OFF = no(409, "CTP turned off one of your backends, so no other key can go in for now. Ask CTP about it.");
const LIMITS_FIRST = no(409, "CTP set limits for another backend of yours, so CTP sets the ones for this backend first. Ask CTP to do that, and then pick the models.");
const CTP_DELETES = no(409, "CTP turned this one off, so only CTP can delete it. To stop your key now, turn it off at your provider.");

/** The new ones that wait until an Admin sets their limits, because the same owner has or had one with limits from CTP. By their short names. */
export async function waitForLimits(db: Db, backends: readonly Pick<BroughtBackend, "short" | "owner" | "offers" | "status">[]): Promise<Set<string>> {
  const fresh = backends.filter(({ offers, status }) => offers.length === 0 && status !== "deleted" && status !== "deleting");
  if (fresh.length === 0) return new Set();
  const rows = await db.auditLog.findMany({ where: { action: { in: ["partner_backend.change_asked", "partner_backend.changed", "partner_backend.change_refused"] }, targetType: "partner_backend", targetId: { in: backends.map(({ short }) => short) } }, orderBy: { createdAt: "asc" }, select: { id: true, action: true, targetId: true, metadata: true } });
  /** What an Admin set last for each. Only their change has `keyLimit`. */
  const set = new Map<string, boolean>();
  /** What was asked for and has no second entry that says what came of it, by that request. It can be there, so limits in it count for the others. */
  const unsure = new Map<string, Map<string, boolean>>();
  for (const { id, action, targetId, metadata } of rows) {
    const limits = z.object({ limit: z.number().nullable(), keyLimit: z.number().nullable(), asked: z.string().optional() }).safeParse(metadata).data;
    if (!limits) continue;
    const some = limits.limit !== null || limits.keyLimit !== null;
    const open = unsure.get(targetId) ?? new Map<string, boolean>();
    unsure.set(targetId, open);
    if (action === "partner_backend.change_asked") open.set(id, some);
    // A refusal only says something about its own request.
    else if (action === "partner_backend.change_refused") open.delete(limits.asked ?? "");
    else {
      set.set(targetId, some);
      // What was saved replaced everything that was asked for before it.
      const before = [...open.keys()];
      const last = before.indexOf(limits.asked ?? "");
      for (const one of last < 0 ? before : before.slice(0, last + 1)) open.delete(one);
    }
  }
  const canHave = (short: string) => set.get(short) || [...(unsure.get(short)?.values() ?? [])].some(Boolean);
  return new Set(fresh.filter(({ short, owner }) => !set.has(short) && backends.some((one) => one.owner === owner && canHave(one.short))).map(({ short }) => short));
}

export const ticketSchema = z.discriminatedUnion("action", [z.strictObject({ action: z.literal("create"), short: newShortSchema, name: backendNameSchema }), z.strictObject({ action: z.literal("replace"), short: shortSchema })]);
const ticketAnswer = z.object({ ticket: z.string().regex(/^bt_[0-9a-f]{64}$/), upload: z.literal("/brought-key") });
export type TicketResult = { ok: true; ticket: string; /** Where the browser sends the key: the router itself. */ upload: string } | Refused;

/** One use of the page where a key goes in. The ticket is for the owner's browser alone, so it's in no log and no record. */
export async function askTicket(db: Db, router: Router | null, { ownerId, asked }: { ownerId: string; asked: z.infer<typeof ticketSchema> }, fetcher: typeof fetch = fetch): Promise<TicketResult> {
  const now = await readBrought(router, ownerId, fetcher);
  if (!router || now.state === "off") return NOT_CONNECTED;
  if (now.state !== "ok") return NO_ANSWER;
  if (!now.ready) return NOT_CONNECTED;
  if (asked.action === "replace" && !now.backends.some(({ short, status }) => short === asked.short && status !== "deleted" && status !== "deleting")) return GONE;
  // Otherwise the same key could come back under another name.
  if (now.backends.some(({ status }) => status === "off")) return ONE_IS_OFF;
  let got: z.infer<typeof ticketAnswer> | null = null;
  const result = await makeChange(
    db,
    router,
    {
      address: `${nextToKeys(router, "brought")}/tickets`,
      method: "POST",
      body: { ...asked, owner: ownerId, ...(asked.action === "create" ? { owner_kind: "partner" } : {}) },
      audit: { actorId: ownerId, targetType: "partner_backend", targetId: asked.short, metadata: { ...(asked.action === "create" ? { name: asked.name } : {}), new: asked.action === "create" } },
      actions: { asked: "partner_backend.key_asked", changed: "partner_backend.key_opened", refused: "partner_backend.key_refused" },
      problems: { 400: "The classroom router didn't take this short name. Pick another one.", 404: GONE.message, 409: asked.action === "create" ? "This short name is taken, or was used before. If another one doesn't work either, you have as many as there can be." : "This backend can't get a new key now. Reload the page.", 503: NOT_CONNECTED.message },
      check: (answer) => void (got = ticketAnswer.parse(answer)),
    },
    fetcher,
  );
  if (!result.ok) return result;
  const { ticket, upload } = got!;
  return { ok: true, ticket, upload: new URL(upload, router.url).href };
}

export const ownerChangeSchema = z
  .strictObject({ short: shortSchema, offers: offersSchema.optional(), limits: z.strictObject({ all: tokensSchema, key: tokensSchema }).optional() })
  .refine(({ offers, limits }) => offers !== undefined || limits !== undefined, "There's nothing to save.");

type Settings = Pick<Change, "body"> & { metadata: Change["audit"] extends infer Audit ? (Audit extends { metadata: infer Metadata } ? Metadata : never) : never };
const change = (router: Router, short: string, actorId: string, { body, metadata }: Settings, note?: string): Change => ({
  address: `${nextToKeys(router, "brought")}/${short}`,
  body,
  audit: { actorId, note, targetType: "partner_backend", targetId: short, metadata },
  actions: { asked: "partner_backend.change_asked", changed: "partner_backend.changed", refused: "partner_backend.change_refused" },
  problems: { 400: NOT_TAKEN, 404: GONE.message, 409: "Something about this backend changed just now. Reload the page." },
  check: (answer) => z.object({ id: z.literal(`${BROUGHT}${short}`) }).parse(answer),
});
/** What the platform doesn't show about a model stays as it is. */
const toOffer = (offer: { name: string; model: string; limit: number | null }, before: BroughtBackend | undefined) => {
  const old = before?.offers.find(({ model }) => model === offer.model);
  return { ...offer, ...(old?.context ? { context: old.context } : {}), ...(old?.output ? { output: old.output } : {}) };
};

/** The models that a partner offers, and their own limits. Only on what's theirs. */
export async function changeByOwner(db: Db, router: Router | null, { ownerId, short, offers, limits }: { ownerId: string } & z.infer<typeof ownerChangeSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const now = await readBrought(router, ownerId, fetcher);
  if (!router || now.state === "off") return NOT_CONNECTED;
  if (now.state !== "ok") return NO_ANSWER;
  const mine = now.backends.find((backend) => backend.short === short && backend.status !== "deleted" && backend.status !== "deleting");
  if (!mine) return GONE;
  // One that never had a model. Its key can have gone in before CTP turned another one off or set its limits.
  if (offers && mine.offers.length === 0) {
    if (now.backends.some(({ status }) => status === "off")) return ONE_IS_OFF;
    if ((await waitForLimits(db, now.backends)).has(short)) return LIMITS_FIRST;
  }
  const set = { ...(offers ? { offers: offers.map((offer) => toOffer(offer, mine)) } : {}), ...(limits ? { owner_limit: limits.all, owner_key_limit: limits.key } : {}) };
  return makeChange(db, router, change(router, short, ownerId, { body: { owner: ownerId, ...set }, metadata: { ...(offers ? { models: offers.map(({ model }) => model) } : {}), ...(limits ? { ownerLimit: limits.all, ownerKeyLimit: limits.key } : {}) } }), fetcher);
}

export const deleteSchema = z.strictObject({ short: shortSchema });
/** For good. The router stops it first, and then deletes its key. An Admin does it for an owner who left, and for one that CTP turned off. */
export async function deleteBrought(db: Db, router: Router | null, { ownerId, short, actorId = ownerId, note }: { ownerId: string; short: string; actorId?: string; note?: string }, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const now = await readBrought(router, ownerId, fetcher);
  if (!router || now.state === "off") return NOT_CONNECTED;
  if (now.state !== "ok") return NO_ANSWER;
  const one = now.backends.find((backend) => backend.short === short && backend.status !== "deleted");
  if (!one) return GONE;
  if (one.status === "off" && actorId === ownerId) return CTP_DELETES;
  const { address, ...rest } = change(router, short, actorId, { body: {}, metadata: {} }, note);
  const result = await makeChange(db, router, { ...rest, method: "DELETE", address: `${address}?owner=${encodeURIComponent(ownerId)}`, actions: { asked: "partner_backend.delete_asked", changed: "partner_backend.deleted", refused: "partner_backend.delete_refused" }, check: (answer) => z.object({ deleted: z.literal(true), key_deleted: z.literal(true) }).parse(answer) }, fetcher);
  return !result.ok && result.unclear ? { ...result, message: "We couldn't tell if its key is deleted. Reload the page. If the backend is still there, press Delete again." } : result;
}

/** When someone's account closes, so no key of theirs stays in the router. What didn't work is still on the staff page. */
export async function deleteBroughtOf(db: Db, router: Router | null, { actorId, ownerId }: { actorId: string; ownerId: string }, fetcher: typeof fetch = fetch): Promise<void> {
  try {
    const theirs = await readBrought(router, ownerId, fetcher);
    if (theirs.state === "off") return;
    if (theirs.state !== "ok") throw new Error("no answer");
    for (const { short, status } of theirs.backends) if (status !== "deleted" && !(await deleteBrought(db, router, { ownerId, short, actorId, note: "Their account was removed" }, fetcher)).ok) throw new Error("not deleted");
  } catch {
    logError("router.brought.not_deleted");
  }
}

/** Whether nobody is there anymore who could delete it. */
export const hasLeft = async (db: Db, ownerId: string) => (await db.user.count({ where: { id: ownerId, ...isPartner() } })) === 0;

const note = auditNoteSchema;
export const staffChangeSchema = z.discriminatedUnion("do", [
  z.strictObject({ do: z.literal("approve"), short: shortSchema, /** What they looked at. The router refuses when it's something else by then. */ host: z.string().min(4).max(200), setup: z.string().min(1).max(100), note }),
  z.strictObject({ do: z.literal("state"), short: shortSchema, on: z.boolean(), note }),
  z.strictObject({ do: z.literal("remove_model"), short: shortSchema, model: z.string().min(1).max(40), note }),
  z.strictObject({ do: z.literal("delete"), short: shortSchema, note }),
  z.strictObject({ do: z.literal("limits"), short: shortSchema, all: tokensSchema, key: tokensSchema, note }),
]);
export type StaffChange = z.infer<typeof staffChangeSchema>;
/** Whatever takes something away from people needs a note. */
export const needsWhy = (asked: StaffChange) => asked.do !== "approve" && !(asked.do === "state" && asked.on);

/** What Admins do with a partner's backend. They can't see its key or put one in. */
export async function changeByStaff(db: Db, { router, deleter }: { /** With the token of staff. */ router: Router | null; /** With the token of the owners, because only that one deletes. */ deleter: Router | null }, { actorId, asked }: { actorId: string; asked: StaffChange }, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const now = await readBrought(router, null, fetcher);
  if (!router || now.state === "off") return NOT_CONNECTED;
  if (now.state !== "ok") return NO_ANSWER;
  const one = now.backends.find((backend) => backend.short === asked.short && backend.status !== "deleted");
  if (!one || (one.status === "deleting" && asked.do !== "delete")) return GONE;
  if (asked.do === "delete") return one.status === "off" || one.status === "deleting" || (await hasLeft(db, one.owner)) ? deleteBrought(db, deleter, { ownerId: one.owner, short: asked.short, actorId, note: asked.note }, fetcher) : no(409, "Its owner is still an EPL partner here, so turn it off first. Then you can delete it.");
  const send = (set: Settings, more: Partial<Change> = {}) => makeChange(db, router, { ...change(router, asked.short, actorId, set, asked.note), ...more }, fetcher);
  const under = `${nextToKeys(router, "brought")}/${asked.short}`;
  switch (asked.do) {
    case "approve":
      if (one.host !== asked.host || one.setup !== asked.setup) return no(409, LOOK_AGAIN);
      return send({ body: { host: asked.host, setup: asked.setup }, metadata: { host: asked.host } }, { method: "POST", address: `${under}/approve`, problems: { 400: NOT_TAKEN, 404: GONE.message, 409: LOOK_AGAIN }, actions: { asked: "partner_backend.approve_asked", changed: "partner_backend.approved", refused: "partner_backend.approve_refused" } });
    case "state":
      return send({ body: { state: asked.on ? "on" : "off" }, metadata: { on: asked.on } }, { method: "POST", address: `${under}/state`, actions: { asked: "partner_backend.state_asked", changed: "partner_backend.state_changed", refused: "partner_backend.state_refused" } });
    case "remove_model": {
      const gone = one.offers.find(({ name }) => name === asked.model);
      if (!gone) return no(409, "That model is gone already. Reload the page.");
      return send({ body: { offers: one.offers.filter((offer) => offer !== gone).map(({ name, model, limit }) => toOffer({ name, model, limit }, one)) }, metadata: { removed: gone.model } });
    }
    case "limits":
      return send({ body: { limit: asked.all, key_limit: asked.key }, metadata: { limit: asked.all, keyLimit: asked.key } });
  }
}
