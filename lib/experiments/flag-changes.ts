// Changes to a flag from /platform/flags. Who may do that is checked in the route, with `flags.manage`. Each change is in the audit log.

import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import type { Role } from "../roles";
import type { FlagChange, Rollout } from "./flag-rollout";

export type FlagResult = { ok: true } | { ok: false; status: 404 | 409; message: string };
const rolloutOf = (flag: { enabled: boolean; rolloutPercent: number; roles: Role[] }): Rollout => ({ enabled: flag.enabled, percent: flag.rolloutPercent, roles: flag.roles });
const STATE = { enabled: true, rolloutPercent: true, roles: true } as const;

/** Off, so nothing changes for anyone yet. */
export async function addFlag(db: Db, actorId: string, { key, description }: { key: string; description: string }): Promise<FlagResult> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.featureFlag.createMany({ data: { key, description, enabled: false, rolloutPercent: 0 }, skipDuplicates: true });
    if (count === 0) return { ok: false, status: 409, message: "There's a flag with that name already." };
    await writeAudit(tx, { actorId, action: "flag.added", targetType: "feature_flag", targetId: key });
    return { ok: true };
  });
}

export async function changeFlag(db: Db, actorId: string, change: FlagChange): Promise<FlagResult> {
  const { key } = change;
  return db.$transaction(async (tx) => {
    const before = await tx.featureFlag.findUnique({ where: { key }, select: STATE });
    if (!before) return { ok: false, status: 404, message: "That flag isn't there." };
    const from = rolloutOf(before);
    if ("off" in change) {
      const { count } = await tx.featureFlag.updateMany({ where: { key, enabled: true }, data: { enabled: false } });
      if (count > 0) await writeAudit(tx, { actorId, action: "flag.turned_off", targetType: "feature_flag", targetId: key, metadata: { from } });
      return { ok: true };
    }
    const to: Rollout = { enabled: true, percent: change.percent, roles: change.roles };
    const { count } = await tx.featureFlag.updateMany({ where: { key, updatedAt: new Date(change.seen) }, data: { enabled: true, rolloutPercent: to.percent, roles: to.roles } });
    if (count === 0) return { ok: false, status: 409, message: "Someone changed this flag since you opened the page. It shows the latest now, so look again." };
    if (JSON.stringify(from) !== JSON.stringify(to)) await writeAudit(tx, { actorId, action: "flag.rolled_out", targetType: "feature_flag", targetId: key, metadata: { from, to } });
    return { ok: true };
  });
}
