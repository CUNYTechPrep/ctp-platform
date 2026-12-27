// Staff start with every model, so a list that was saved for them isn't right for what they are afterwards.
// Server only, in the transaction that takes the role away.

import type { Prisma } from "../../generated/prisma/client";
import { writeAudits } from "../admin/write-audit";
import { mayUse } from "./models";

/** Whoever isn't on staff anymore starts again with what everyone has. */
export async function endStaffModels(tx: Prisma.TransactionClient, actorId: string, userIds: readonly string[]): Promise<void> {
  if (userIds.length === 0) return;
  const rows = await tx.modelGrant.findMany({ where: { userId: { in: [...userIds] } }, select: { userId: true, models: true } });
  await tx.modelGrant.deleteMany({ where: { userId: { in: [...userIds] } } });
  const next = mayUse({ saved: null, team: false });
  await writeAudits(tx, rows.map(({ userId, models }) => {
    const before = mayUse({ saved: models, team: false });
    return { actorId, action: "router_key.grant_changed", targetType: "user", targetId: userId!, metadata: { give: next.filter((name) => !before.includes(name)), take: before.filter((name) => !next.includes(name)) } };
  }));
}
