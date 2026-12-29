// Letting a staff member's own backend go on with one of CTP's when it's full (docs/ai.md). CTP pays from there on, so
// only an Admin turns it on, with a maximum a month. It ends with the owner: another one, or leaving staff. The router knows
// only that a backend isn't CTP's, so that it's never on for a partner's is decided here. Server only. The routes check who's asking.

import { z } from "zod";

import { auditNoteSchema } from "../admin/audit-note";
import type { Db } from "../auth/store";
import { ownerMark, ownerOf, type Backend } from "./backends";
import type { Router } from "./create-router-key";
import { readOwners } from "./owner-rows";
import { accountIdSchema, NO_FAILOVER, NOT_SET_UP, readBackends, toBackends } from "./router-backends";
import { checkChange, makeChange, nextToKeys, type Refused, type SaveResult } from "./router-change";

export const staffFailoverSchema = z.strictObject({
  backend: accountIdSchema,
  /** Null turns it off. */
  set: z.strictObject({ failover: accountIdSchema, failoverMax: z.number().min(1).max(100_000) }).nullable(),
  /** The owner that the page showed. */
  seen: z.string().max(2000),
  note: auditNoteSchema,
});
type Setting = z.infer<typeof staffFailoverSchema>;

const PROBLEMS = { 400: "The classroom router didn't take this. Nothing changed." };
const NO_ANSWER: Refused = { ok: false, status: 503, message: "The classroom router didn't say how the backends are now, so nothing changed. Try again in a moment." };
const refused = (status: Refused["status"], message: string): Refused => ({ ok: false, status, message: `${message} Nothing changed.` });

const change = (address: string, actorId: string, backend: string, set: Setting["set"], ownerId: string | null, note?: string) => ({
  address,
  body: { backends: { [backend]: set ? { owner: ownerId, failover_allowed: true, failover: set.failover, failover_max: set.failoverMax } : NO_FAILOVER } },
  problems: PROBLEMS,
  audit: { actorId, targetType: "router_backend", targetId: backend, metadata: { set: set ?? { failover: null } }, note },
  actions: { asked: "router_backend.failover_change_asked", changed: "router_backend.failover_changed", refused: "router_backend.failover_change_refused" },
  check: (answer: unknown) => {
    const account = toBackends(answer).backends.find(({ id }) => id === backend)?.account;
    if (account?.failoverAllowed !== (set !== null) || account.failover !== (set?.failover ?? null) || account.failoverMax !== (set?.failoverMax ?? null)) throw new Error("not this change");
  },
});

/** Why this one can't be what a full backend goes on with, or null. */
const wrongTarget = (backend: string, to: Backend | undefined) => (!to?.account || to.account.partner || !to.ready || to.id === backend ? refused(409, "A full backend can only go on with one of CTP's that works now.") : null);

/** With `check` nothing changes, and the answer says what it does to all keys together. */
export async function setStaffFailover(db: Db, router: Router | null, { actorId, check = false, backend, set, seen, note }: { actorId: string; check?: boolean } & Setting, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return NO_ANSWER;
  const one = now.backends.find(({ id }) => id === backend);
  if (!one?.account) return refused(404, "The classroom router doesn't have that backend.");
  if (one.account.failoverAllowed === null) return refused(503, "The classroom router can't do this yet.");
  const ownerNow = async () => ownerOf(one, await readOwners(db));
  const owned = await ownerNow();
  if (ownerMark(owned) !== seen) return refused(409, "The owner changed since you opened this page. It shows the latest now, so look again.");
  if (set === null) {
    if (!one.account.failoverAllowed) return refused(409, "It's off already.");
  } else {
    if (owned.kind !== "STAFF") return refused(409, "Only a backend of someone on staff can go on with one of CTP's.");
    const wrong = wrongTarget(backend, now.backends.find(({ id }) => id === set.failover));
    if (wrong) return wrong;
  }
  const request = change(address, actorId, backend, set, owned.kind === "STAFF" ? owned.person.id : null, note);
  if (check) return checkChange(router, request, fetcher);
  const result = await makeChange(db, router, request, fetcher);
  // The owner can have changed while the router was busy. Also when it isn't clear whether the router did it.
  if (set === null || (!result.ok && !result.unclear) || ownerMark(await ownerNow()) === seen) return result;
  const off = await stopFailover(db, router, { actorId, backend }, fetcher);
  return off ? refused(409, "The owner changed just now, so this is off.") : { ok: false, status: 502, message: "The owner changed just now, and the classroom router didn't confirm that this is off. Reload the page and turn it off." };
}

/** Turns it off if it's on. True when the router says that it's off, or never could do it. Any other answer isn't a yes, also one that refuses our token. */
export async function stopFailover(db: Db, router: Router, { actorId, backend }: { actorId: string; backend: string }, fetcher: typeof fetch): Promise<boolean> {
  const address = nextToKeys(router, "backends");
  if (!address) return false;
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return false;
  if (!now.backends.find(({ id }) => id === backend)?.account?.failoverAllowed) return true;
  return (await makeChange(db, router, change(address, actorId, backend, null, null), fetcher)).ok;
}

/** Before someone leaves staff or their account closes: CTP doesn't go on paying for their backends. False when the router didn't confirm it. */
export async function stopFailoversOf(db: Db, router: Router | null, { actorId, userId }: { actorId: string; userId: string }, fetcher: typeof fetch): Promise<boolean> {
  const owns = await db.backendOwner.findMany({ where: { userId, kind: "STAFF" }, orderBy: { backend: "asc" }, select: { backend: true } });
  return stopFailovers(db, router, { actorId, backends: owns.map(({ backend }) => backend) }, fetcher);
}

/** And once more for the ones they had, after that's saved: an Admin can have turned it on in between. */
export async function stopFailovers(db: Db, router: Router | null, { actorId, backends }: { actorId: string; backends: readonly string[] }, fetcher: typeof fetch): Promise<boolean> {
  // Without a router nobody can say that one they own is off.
  if (!router) return backends.length === 0;
  let all = true;
  for (const backend of backends) if (!(await stopFailover(db, router, { actorId, backend }, fetcher))) all = false;
  return all;
}
