// Staff start with every model, so a list that was saved for them isn't right for what they are afterwards.
// Server only, in the transaction that takes the role away.

import type { Prisma } from "../../generated/prisma/client";
import { writeAudits } from "../admin/write-audit";
import { mayUse } from "./models";

/** What someone may use once they aren't on staff. */
export const AFTER_STAFF = mayUse({ saved: null, team: false });

/** Whoever isn't on staff anymore starts again with what everyone has. The audit log has it too when nothing was saved for them, because then they had every model. */
export async function endStaffModels(tx: Prisma.TransactionClient, actorId: string, userIds: readonly string[]): Promise<void> {
  if (userIds.length === 0) return;
  const rows = await tx.modelGrant.findMany({ where: { userId: { in: [...userIds] } }, select: { userId: true, models: true } });
  await tx.modelGrant.deleteMany({ where: { userId: { in: [...userIds] } } });
  const saved = new Map(rows.map(({ userId, models }) => [userId, models]));
  await writeAudits(tx, userIds.flatMap((userId) => {
    const before = mayUse({ saved: saved.get(userId) ?? null, team: false, staff: true });
    const [give, take] = [AFTER_STAFF.filter((name) => !before.includes(name)), before.filter((name) => !AFTER_STAFF.includes(name))];
    return give.length + take.length > 0 ? [{ actorId, action: "router_key.grant_changed", targetType: "user", targetId: userId, metadata: { give, take } }] : [];
  }));
}
