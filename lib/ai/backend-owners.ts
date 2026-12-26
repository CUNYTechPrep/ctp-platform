// Which EPL partners an account of the classroom router belongs to (`backend_owners`). A row only
// counts while the person has the role and an active account, and that's checked on every read.
// Server only. The routes check who's asking.

import { z } from "zod";

import type { Db } from "../auth/store";
import { hasRole, rolesOf } from "../roles";
import type { Backends } from "./backends";
import { accountIdSchema } from "./router-backends";

export const ownerSchema = z.strictObject({ backend: accountIdSchema, userId: z.string().min(1).max(64), owner: z.boolean() });

const canOwn = () => ({ status: "ACTIVE" as const, ...hasRole("EPL_PARTNER") });

export type Partner = { id: string; name: string; /** Their email. It tells two people with one name apart. */ handle: string };
export type Owner = Partner & { backend: string; /** False for someone who isn't an EPL partner anymore, so they can't open anything. */ active: boolean };
const partner = ({ id, name, email }: { id: string; name: string; email: string }): Partner => ({ id, name: name.trim() || email, handle: email });

/** For staff: every owner, and everyone who can be one. */
export async function listOwners(db: Db): Promise<{ owners: Owner[]; partners: Partner[] }> {
  const [rows, partners] = await Promise.all([
    db.backendOwner.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { backend: true, user: { select: { id: true, name: true, email: true, status: true, role: true, extraRoles: true } } } }),
    db.user.findMany({ where: canOwn(), orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true } }),
  ]);
  return { owners: rows.map(({ backend, user }) => ({ ...partner(user), backend, active: user.status === "ACTIVE" && rolesOf(user).includes("EPL_PARTNER") })), partners: partners.map(partner) };
}

/** The accounts someone owns now, by the router's ids. */
export async function ownedBy(db: Db, userId: string): Promise<string[]> {
  const rows = await db.backendOwner.findMany({ where: { userId, user: canOwn() }, orderBy: { createdAt: "asc" }, select: { backend: true } });
  return rows.map(({ backend }) => backend);
}

type Result = { ok: true } | { ok: false; status: 404 | 409 | 503; message: string };
/** Adds an owner or takes one off, with one entry in the audit log. Nothing about it is in the router. */
export async function setOwner(db: Db, backends: Backends, { actorId, backend, userId, owner }: { actorId: string } & z.infer<typeof ownerSchema>): Promise<Result> {
  if (owner) {
    if (backends.state !== "ok") return { ok: false, status: 503, message: "The classroom router didn't answer, so we can't tell if a partner pays for this account. Try again in a moment." };
    const account = backends.backends.find(({ id }) => id === backend)?.account;
    if (!account) return { ok: false, status: 404, message: "The classroom router doesn't have that account." };
    if (!account.partner) return { ok: false, status: 409, message: "Say first that a partner pays for this account." };
  }
  return db.$transaction(async (tx): Promise<Result> => {
    if (owner && !(await tx.user.findFirst({ where: { id: userId, ...canOwn() }, select: { id: true } }))) return { ok: false, status: 409, message: "Only someone with the EPL Partner role and an open account can be an owner." };
    const { count } = owner ? await tx.backendOwner.createMany({ data: [{ backend, userId }], skipDuplicates: true }) : await tx.backendOwner.deleteMany({ where: { backend, userId } });
    if (count > 0) await tx.auditLog.create({ data: { actorId, action: owner ? "router_backend.owner_added" : "router_backend.owner_removed", targetType: "user", targetId: userId, metadata: { backend } } });
    return { ok: true };
  });
}
