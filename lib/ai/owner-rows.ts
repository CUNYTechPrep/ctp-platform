// Ending who owns an account of the classroom router. It runs in the transaction of whatever ends
// it: a partner doesn't pay anymore, someone isn't an EPL partner anymore, or their account closes.

import type { Prisma } from "../../generated/prisma/client";
import { writeAudits } from "../admin/write-audit";

/** With one entry in the audit log for each. An `actorId` of null is a change nobody asked for by hand. */
export async function endOwners(tx: Prisma.TransactionClient, actorId: string | null, where: { backend: string } | { userId: { in: string[] } }): Promise<void> {
  const rows = await tx.backendOwner.findMany({ where, select: { id: true, backend: true, userId: true } });
  if (rows.length === 0) return;
  await tx.backendOwner.deleteMany({ where: { id: { in: rows.map(({ id }) => id) } } });
  await writeAudits(tx, rows.map(({ backend, userId }) => ({ actorId, action: "router_backend.owner_removed", targetType: "user", targetId: userId, metadata: { backend } })));
}
