// Who owns the accounts of the classroom router (`backend_owners`), and ending that. A row only counts while the person
// has the role that goes with it and an active account. It ends in the transaction of whatever ends it: someone
// loses the role, or their account closes. The backend then needs an owner. Server only.

import { writeAudits } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { hasRole, rolesOf, type Role } from "../roles";
import type { OwnerKind, OwnerPerson, OwnerRow } from "./backends";

type Reads = Db | Tx;
export type { OwnerKind };
export const OWNER_ROLES = { STAFF: "STAFF", PARTNER: "EPL_PARTNER" } as const satisfies Record<OwnerKind, Role>;
/** Who can be an owner of this kind. */
export const canOwn = (kind: OwnerKind) => ({ status: "ACTIVE" as const, ...hasRole(OWNER_ROLES[kind]) });

const PERSON = { id: true, name: true, email: true } as const;
const personOf = ({ id, name, email }: { id: string; name: string; email: string }, kind: OwnerKind): OwnerPerson => ({ id, name: name.trim() || email, handle: email, kind });

/** Every row, the oldest first. ownerOf() in backends.ts says what they mean. */
export async function readOwners(db: Reads): Promise<OwnerRow[]> {
  const rows = await db.backendOwner.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { backend: true, kind: true, user: { select: { ...PERSON, status: true, role: true, extraRoles: true } } } });
  // Someone deleted while this reads can be gone already, and their rows with them.
  return rows.filter(({ user }) => user).map(({ backend, kind, user }) => ({ ...personOf(user, kind), backend, active: user.status === "ACTIVE" && rolesOf(user).includes(OWNER_ROLES[kind]) }));
}

/** Everyone who can own a backend. */
export async function listPossibleOwners(db: Reads): Promise<OwnerPerson[]> {
  const [staff, partners] = await Promise.all((["STAFF", "PARTNER"] as const).map(async (kind) => (await db.user.findMany({ where: canOwn(kind), orderBy: [{ name: "asc" }, { id: "asc" }], select: PERSON })).map((user) => personOf(user, kind))));
  return [...staff!, ...partners!];
}

/** With one entry in the audit log for each. An `actorId` of null is a change nobody asked for by hand. */
export async function endOwners(tx: Tx, actorId: string | null, where: { userId: { in: string[] }; kind?: OwnerKind }): Promise<string[]> {
  const rows = await tx.backendOwner.findMany({ where, select: { id: true, backend: true, userId: true, kind: true } });
  if (rows.length === 0) return [];
  await tx.backendOwner.deleteMany({ where: { id: { in: rows.map(({ id }) => id) } } });
  await writeAudits(tx, rows.map(({ backend, userId }) => ({ actorId, action: "router_backend.owner_removed", targetType: "user", targetId: userId, metadata: { backend } })));
  return rows.flatMap(({ backend, kind }) => (kind === "STAFF" ? [backend] : []));
}
