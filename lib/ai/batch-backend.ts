// Moves the keys of several people to one model backend, or back to the usual ones. The router takes all of them at
// once or none, so its answer about the limit is about all of them together. The rules are the ones for one key
// (router-backends.ts), asked for each person. A team's key isn't a person's, so it stays where it is. Server only.

import type { BatchPlan, BatchResult } from "../admin/batch-words";
import { mayHandleKeys, fellowPlaces } from "../admin/scope";
import type { Db } from "../auth/store";
import { isOffCohort } from "../cohorts/partners";
import { can, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { notRecorded, recordBackendsOf, withoutBrought } from "./backend-keys";
import { backendName, mayChangeBackend, maySeeBackend, ownerOf } from "./backends";
import type { CodeUse } from "./code-use";
import type { Router } from "./create-router-key";
import { works } from "./key-dates";
import { readOwners } from "./owner-rows";
import { platformKeyOf } from "./platform-key";
import { checkChange, makeChange, nextToKeys } from "./router-change";
import { accountWith, mayGiveKeys, mayTakeKey, NOT_SET_UP, NOT_YOUR_BACKEND, readBackends, toBackends, type Ok } from "./router-backends";
import { logError } from "../observability/log";

type Give = { actorId: string; who: Who; userIds: readonly string[]; /** Null for the usual ones. */ backend: string | null; note?: string; check: boolean; now?: Date };
type Planned = BatchPlan & { keys: string[]; /** Every key of theirs that isn't off, also one past its last day. */ linked: string[] };

const USUAL = "The usual ones";
const NO_ANSWER = { ok: false, status: 503, message: "The classroom router didn't say how the keys are now, so nothing changed. Try again in a moment." } as const;

async function planFor(db: Db, there: Ok, use: Extract<CodeUse, { state: "ok" }>, { actorId, who, userIds, backend, now = new Date() }: Give): Promise<Planned[]> {
  const actor = { id: actorId, admin: can(who, "router.accounts") };
  const [rows, platform, found] = await Promise.all([
    readOwners(db),
    platformKeyOf(db),
    db.user.findMany({ where: { id: { in: [...userIds] }, status: { not: "CLOSED" } }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true, role: true, extraRoles: true, cohortMemberships: fellowPlaces(now), routerKeys: { select: { routerId: true } } } }),
  ]);
  // A key for a backend that a partner brought stays there.
  const stay = new Set((await withoutBrought(db, found.flatMap(({ routerKeys }) => routerKeys))).map(({ routerId }) => routerId));
  const people = found.map((person) => ({ ...person, routerKeys: person.routerKeys.filter(({ routerId }) => stay.has(routerId)) }));
  const known = new Map([...use.keys, ...use.models].map((key) => [key.id, key]));
  const partners = backend !== null && rows.some((row) => row.backend === backend && row.kind === "PARTNER");
  const isLinked = (id: string) => known.has(id) && known.get(id)!.state !== "off";
  const missing = await notRecorded(db, new Map(people.flatMap(({ routerKeys }) => routerKeys).filter(({ routerId }) => isLinked(routerId)).map(({ routerId }) => [routerId, accountWith(there, routerId)])));
  const plans: Planned[] = [];
  for (const person of people) {
    // A paused key moves too, so it's in the right place when it goes on. One that's off for good doesn't matter anymore.
    const keys = person.routerKeys.map(({ routerId }) => routerId).filter((id) => { const key = known.get(id); return key && (key.state === "paused" || works(key, now)); });
    const on = [...new Set(keys.map((id) => accountWith(there, id)))];
    const names = on.map((id) => { const one = there.backends.find((each) => each.id === id); return !one ? USUAL : maySeeBackend(actor, ownerOf(one, rows)) ? backendName(one) : "Another backend"; });
    const handles = actor.admin || person.id === actorId ? null : mayHandleKeys(who, rolesOf(person), person.cohortMemberships, now);
    const linked = person.routerKeys.map(({ routerId }) => routerId).filter(isLinked);
    const wasTheirs = (id: string) => missing.get(id)?.every((was) => { const one = there.backends.find((each) => each.id === was); return one && mayChangeBackend(actor, ownerOf(one, rows)); });
    // One that's there already isn't taken from anyone. One that's back on the usual ones was, by whoever our record says.
    const taken = keys.filter((id) => backend === null || accountWith(there, id) !== backend).map((id) => mayTakeKey(there, rows, actor, id) ?? (wasTheirs(id) ? true : null));
    const why = async (): Promise<string | null> => {
      if (handles) return handles;
      if (keys.length === 0) return "They have no key of their own that works.";
      if (keys.includes(platform ?? "")) return "That's the platform's own key.";
      // The router can have moved them when our record failed, or when its answer got lost. Saving again then makes the record.
      if (on.length === 1 && on[0] === backend && !linked.some((id) => missing.has(id))) return "They're on it already.";
      // An owner who isn't an Admin gives back only what's on theirs.
      if (taken.includes(false) || (backend === null && !actor.admin && taken.includes(null))) return "They're on a backend that only its owner can change.";
      return partners && backend !== null && (await isOffCohort(db, backend, person.id, now)) ? "They aren't in a cohort of the EPL partner who owns it." : null;
    };
    const skip = await why();
    // Whoever may not handle their keys doesn't read here if they have any.
    plans.push({ id: person.id, name: person.name.trim() || person.email, now: handles || keys.length === 0 ? null : names.join(", "), keys, linked, skip });
  }
  return plans;
}

export async function giveBackend(db: Db, router: Router | null, give: Give, readUse: () => Promise<CodeUse>, fetcher: typeof fetch = fetch): Promise<BatchResult> {
  const { actorId, who, backend, note, check } = give;
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const [there, use] = await Promise.all([readBackends(router, fetcher), readUse()]);
  if (there.state !== "ok" || use.state !== "ok") return NO_ANSWER;
  if (backend !== null) {
    const refused = there.backends.some(({ id, account, ready }) => id === backend && account && ready) ? mayGiveKeys(there, await readOwners(db), { id: actorId, admin: can(who, "router.accounts") }, backend) : NOT_YOUR_BACKEND;
    if (refused) return refused;
  }
  const plans = await planFor(db, there, use, give);
  const people = plans.map(({ keys: _keys, linked: _linked, ...plan }): BatchPlan => plan);
  const changing = plans.filter(({ skip }) => skip === null);
  const moving = changing.flatMap(({ keys }) => keys);
  if (moving.length === 0) return { ok: true, people };
  const request = { address, body: { keys: Object.fromEntries(moving.map((routerId) => [routerId, backend])) }, problems: { 400: "The classroom router didn't take this. Nothing changed.", 404: "The classroom router doesn't have one of these keys anymore. Nothing changed." } };
  // What doesn't fit is said together with who it's about.
  if (check) {
    const answer = await checkChange(router, request, fetcher);
    return answer.ok ? { ok: true, people, warnings: answer.warnings } : { ...answer, people };
  }
  const each = moving.map((routerId) => ({ targetType: "router_key", targetId: routerId, metadata: { routerId, backend } }));
  const saved = await makeChange(db, router, { ...request, actions: { asked: "router_backend.key_change_asked", changed: "router_backend.key_changed", refused: "router_backend.key_change_refused" }, audit: { actorId, note, each }, check: toBackends }, fetcher);
  if (!saved.ok) return saved;
  try {
    // Keys that share their limits move together, so it goes by what the router says now, about all of their keys.
    const after = await readBackends(router, fetcher);
    if (after.state !== "ok") throw new Error("the router didn't say which keys moved");
    await recordBackendsOf(db, new Map(changing.flatMap(({ linked }) => linked).map((id) => [id, accountWith(after, id)])));
  } catch {
    logError("router.batch.not_saved");
    return { ok: false, status: 503, message: "The classroom router did it, but we couldn't save our own note of it. Reload the page and save it again." };
  }
  return { ok: true, people, warnings: saved.warnings };
}
