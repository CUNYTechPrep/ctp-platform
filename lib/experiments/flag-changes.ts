// Changes to a flag from /platform/flags. The route checks who they are, and this whether the flag is locked for them. Each change is in the audit log.

import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import type { FlagChange, Rollout } from "./flag-rollout";
import { settingCounts, type FlagRow } from "./flags";
import { LOCKED_FLAGS } from "./locked-flags";

export type FlagResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };
const rolloutOf = (flag: FlagRow, list: readonly string[]): Rollout => ({ enabled: flag.enabled && settingCounts(flag, list), percent: flag.rolloutPercent, roles: flag.roles });
const STATE = { key: true, setWhileLocked: true, enabled: true, rolloutPercent: true, roles: true } as const;

/** `all` is for someone who may change locked ones too. */
export type FlagChanger = { actorId: string; all: boolean };
const locked = (key: string, { all }: FlagChanger, list: readonly string[]): FlagResult | null =>
  !all && list.includes(key) ? { ok: false, status: 403, message: "This flag is locked, because protected code uses it. Ask CTP's staff to change it." } : null;
/** Saved with each setting, so that one from before a flag was locked never counts. */
const whileLocked = (key: string, { all }: FlagChanger, list: readonly string[]) => all && list.includes(key);

/** Off, so nothing changes for anyone yet. */
export async function addFlag(db: Db, by: FlagChanger, { key, description }: { key: string; description: string }, list = LOCKED_FLAGS): Promise<FlagResult> {
  const refused = locked(key, by, list);
  if (refused) return refused;
  const { actorId } = by;
  return db.$transaction(async (tx) => {
    const { count } = await tx.featureFlag.createMany({ data: { key, description, enabled: false, rolloutPercent: 0, setWhileLocked: whileLocked(key, by, list) }, skipDuplicates: true });
    if (count === 0) return { ok: false, status: 409, message: "There's a flag with that name already." };
    await writeAudit(tx, { actorId, action: "flag.added", targetType: "feature_flag", targetId: key });
    return { ok: true };
  });
}

export async function changeFlag(db: Db, by: FlagChanger, change: FlagChange, list = LOCKED_FLAGS): Promise<FlagResult> {
  const { key } = change;
  const refused = locked(key, by, list);
  if (refused) return refused;
  const { actorId } = by;
  const setWhileLocked = whileLocked(key, by, list);
  return db.$transaction(async (tx) => {
    const before = await tx.featureFlag.findUnique({ where: { key }, select: STATE });
    if (!before) return { ok: false, status: 404, message: "That flag isn't there." };
    const from = rolloutOf(before, list);
    if ("off" in change) {
      const { count } = await tx.featureFlag.updateMany({ where: { key, enabled: true }, data: { enabled: false, setWhileLocked } });
      if (count > 0) await writeAudit(tx, { actorId, action: "flag.turned_off", targetType: "feature_flag", targetId: key, metadata: { from } });
      return { ok: true };
    }
    const to: Rollout = { enabled: true, percent: change.percent, roles: change.roles };
    const { count } = await tx.featureFlag.updateMany({ where: { key, updatedAt: new Date(change.seen) }, data: { enabled: true, rolloutPercent: to.percent, roles: to.roles, setWhileLocked } });
    if (count === 0) return { ok: false, status: 409, message: "Someone changed this flag since you opened the page. It shows the latest now, so look again." };
    if (JSON.stringify(from) !== JSON.stringify(to)) await writeAudit(tx, { actorId, action: "flag.rolled_out", targetType: "feature_flag", targetId: key, metadata: { from, to } });
    return { ok: true };
  });
}
