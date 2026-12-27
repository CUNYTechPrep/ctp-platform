// Which EPL partners an account of the classroom router belongs to (`backend_owners`). A row only
// counts while the person has the role and an active account, and while a partner pays for the account.
// That's checked every time, and what the router says is asked then and not kept from before.
// Server only. The routes check who's asking.

import { z } from "zod";

import type { Db } from "../auth/store";
import { hasRole, rolesOf } from "../roles";
import type { Backends } from "./backends";
import type { Router } from "./create-router-key";
import { makeChange, nextToKeys, type SaveResult } from "./router-change";
import { accountIdSchema, NOT_SET_UP, readBackends, toBackends } from "./router-backends";
import { writeAudit } from "../admin/write-audit";

export const ownerSchema = z.strictObject({ backend: accountIdSchema, userId: z.string().min(1).max(64), owner: z.boolean() });

const canOwn = () => ({ status: "ACTIVE" as const, ...hasRole("EPL_PARTNER") });

export type Partner = { id: string; name: string; /** Their email. It tells two people with one name apart. */ handle: string };
export type Owner = Partner & { backend: string; /** False for someone whose account is suspended, so they can't open anything. */ active: boolean };
const partner = ({ id, name, email }: { id: string; name: string; email: string }): Partner => ({ id, name: name.trim() || email, handle: email });

/** For staff: every owner, and everyone who can be one. */
export async function listOwners(db: Db): Promise<{ owners: Owner[]; partners: Partner[] }> {
  const [rows, partners] = await Promise.all([
    db.backendOwner.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { backend: true, user: { select: { id: true, name: true, email: true, status: true, role: true, extraRoles: true } } } }),
    db.user.findMany({ where: canOwn(), orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true } }),
  ]);
  return { owners: rows.map(({ backend, user }) => ({ ...partner(user), backend, active: user.status === "ACTIVE" && rolesOf(user).includes("EPL_PARTNER") })), partners: partners.map(partner) };
}

export type Owned = { state: "ok"; /** The ones they own now. */ backends: Extract<Backends, { state: "ok" }>["backends"]; /** When each of them became theirs, by the account's id. */ since: ReadonlyMap<string, Date> } | { state: "unavailable"; /** Theirs, if a partner still pays. Nothing else about them is known now. */ ids: string[] };
/** The accounts someone owns now. The router is only asked for someone who's an owner. */
export async function ownedBy(db: Db, router: Router | null, userId: string, fetcher: typeof fetch = fetch): Promise<Owned> {
  const rows = await db.backendOwner.findMany({ where: { userId, user: canOwn() }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { backend: true, createdAt: true } });
  const since = new Map(rows.map(({ backend, createdAt }) => [backend, createdAt]));
  if (rows.length === 0) return { state: "ok", backends: [], since };
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return { state: "unavailable", ids: rows.map(({ backend }) => backend) };
  return { state: "ok", backends: rows.flatMap(({ backend }) => now.backends.filter(({ id, account }) => id === backend && account?.partner === true)), since };
}

type Result = { ok: true } | { ok: false; status: 404 | 409 | 503; message: string };
/** Adds an owner or takes one off, with one entry in the audit log. Nothing about it is in the router. */
export async function setOwner(db: Db, router: Router | null, { actorId, backend, userId, owner }: { actorId: string } & z.infer<typeof ownerSchema>, fetcher: typeof fetch = fetch): Promise<Result> {
  if (owner) {
    const now = await readBackends(router, fetcher);
    if (now.state !== "ok") return { ok: false, status: 503, message: "The classroom router didn't answer, so we can't tell if a partner pays for this account. Try again in a moment." };
    const account = now.backends.find(({ id }) => id === backend)?.account;
    if (!account) return { ok: false, status: 404, message: "The classroom router doesn't have that account." };
    if (!account.partner) return { ok: false, status: 409, message: "Say first that a partner pays for this account." };
  }
  return db.$transaction(async (tx): Promise<Result> => {
    // Their roles can't change until this is done.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    if (owner && !(await tx.user.findFirst({ where: { id: userId, ...canOwn() }, select: { id: true } }))) return { ok: false, status: 409, message: "Only someone with the EPL Partner role and an open account can be an owner." };
    const { count } = owner ? await tx.backendOwner.createMany({ data: [{ backend, userId }], skipDuplicates: true }) : await tx.backendOwner.deleteMany({ where: { backend, userId } });
    if (count > 0) await writeAudit(tx, { actorId, action: owner ? "router_backend.owner_added" : "router_backend.owner_removed", targetType: "user", targetId: userId, metadata: { backend } });
    return { ok: true };
  });
}

/** An owner's own limit for an account that they pay for. Any other account is a 404, the same as one that doesn't exist. */
export async function saveOwnerLimit(db: Db, router: Router | null, { actorId, backend, limit }: { actorId: string; backend: string; limit: number | null }, fetcher: typeof fetch = fetch): Promise<{ ok: true; over: boolean } | Extract<SaveResult, { ok: false }>> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const owned = await ownedBy(db, router, actorId, fetcher);
  if (owned.state !== "ok") return { ok: false, status: 503, message: "We can't reach the account right now, so nothing changed. Try again in a minute." };
  if (!owned.backends.some(({ id }) => id === backend)) return { ok: false, status: 404, message: "There's no such account." };
  let over = false;
  const result = await makeChange(
    db,
    router,
    {
      address,
      body: { backends: { [backend]: { owner_limit: limit } } },
      audit: { actorId, targetType: "router_backend", targetId: backend, metadata: { limit } },
      actions: { asked: "router_backend.owner_limit_change_asked", changed: "router_backend.owner_limit_changed", refused: "router_backend.owner_limit_change_refused" },
      problems: { 400: "Type an amount from $0 to $100,000." },
      check: (answer) => {
        const now = toBackends(answer).backends.find(({ id }) => id === backend);
        if (!now?.account?.partner || now.ownerLimit !== limit) throw new Error("not this change");
        over = now.over > 0;
      },
    },
    fetcher,
  );
  return result.ok ? { ok: true, over } : result;
}
