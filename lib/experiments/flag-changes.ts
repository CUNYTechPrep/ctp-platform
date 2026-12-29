// Changes to a flag from /platform/flags. The route checks who they are, and this whether the flag is locked for them. Each change is in the audit log.

import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { isListed } from "./flag-list";
import type { FlagChange, Rollout } from "./flag-rollout";
import { OFF, ON, versionsSchema, type StartTest, type StopTest } from "./flag-tests";
import { settingCounts, whatItTurnsOn, type FlagRow } from "./flags";
import { LOCKED_FLAGS } from "./locked-flags";

export type FlagResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };
const rolloutOf = (flag: FlagRow, list: readonly string[]): Rollout => ({ enabled: flag.enabled && settingCounts(flag, list), percent: flag.rolloutPercent, roles: flag.roles });
const STATE = { key: true, setWhileLocked: true, enabled: true, rolloutPercent: true, roles: true } as const;

/** `all` is for someone who may change locked ones too. */
export type FlagChanger = { actorId: string; all: boolean };
const NEWER: FlagResult = { ok: false, status: 409, message: "Someone changed this flag since you opened the page. It shows the latest now, so look again." };
const NOT_LISTED: FlagResult = { ok: false, status: 404, message: "That flag isn't in the code. A new one comes in with a PR." };
/** A locked one can always be changed, also when it isn't in the list. */
const isKnown = (key: string, list: readonly string[]) => list.includes(key) || isListed(key);
const locked = (key: string, { all }: FlagChanger, list: readonly string[]): FlagResult | null =>
  !all && list.includes(key) ? { ok: false, status: 403, message: "This flag is locked, because protected code uses it. Ask CTP's staff to change it." } : null;
/** Saved with each setting, so that one from before a flag was locked never counts. */
const whileLocked = (key: string, { all }: FlagChanger, list: readonly string[]) => all && list.includes(key);

/**
 * What `where` needs to change the flag that the page showed. The first change of a flag makes its row, still off. Null when someone
 * was faster.
 */
async function asSeen(tx: Tx, key: string, seen: string | null): Promise<{ key: string; updatedAt?: Date } | null> {
  if (seen !== null) return { key, updatedAt: new Date(seen) };
  // It waits for someone who's making the same row.
  const { count } = await tx.featureFlag.createMany({ data: { key, description: whatItTurnsOn(key), enabled: false, rolloutPercent: 0 }, skipDuplicates: true });
  return count === 0 ? null : { key };
}

export async function changeFlag(db: Db, by: FlagChanger, change: FlagChange, list = LOCKED_FLAGS): Promise<FlagResult> {
  const { key } = change;
  if (!isKnown(key, list)) return NOT_LISTED;
  const refused = locked(key, by, list);
  if (refused) return refused;
  const { actorId } = by;
  const setWhileLocked = whileLocked(key, by, list);
  return db.$transaction(async (tx) => {
    const where = "off" in change ? { key } : await asSeen(tx, key, change.seen);
    if (!where) return NEWER;
    // Whoever changes it at the same time waits here, so the audit log has what it really was.
    await tx.$queryRaw`SELECT "id" FROM "feature_flags" WHERE "key" = ${key} FOR UPDATE`;
    const before = await tx.featureFlag.findUnique({ where: { key }, select: STATE });
    // Nobody has turned it on yet, so it's off already.
    if (!before) return "off" in change ? { ok: true } : NEWER;
    const from = rolloutOf(before, list);
    if ("off" in change) {
      const { count } = await tx.featureFlag.updateMany({ where: { key, enabled: true }, data: { enabled: false, setWhileLocked } });
      // Off is for when something breaks, so nobody is asked for a version.
      await tx.flagTest.updateMany({ where: { flagKey: key, stoppedAt: null }, data: { stoppedAt: new Date() } });
      if (count > 0) await writeAudit(tx, { actorId, action: "flag.turned_off", targetType: "feature_flag", targetId: key, metadata: { from } });
      return { ok: true };
    }
    const to: Rollout = { enabled: true, percent: change.percent, roles: change.roles };
    if ((await tx.flagTest.count({ where: { flagKey: key, stoppedAt: null } })) > 0) return { ok: false, status: 409, message: "This flag has a test, and new people would change what comes of it. Stop the test first." };
    const { count } = await tx.featureFlag.updateMany({ where, data: { enabled: true, rolloutPercent: to.percent, roles: to.roles, setWhileLocked } });
    if (count === 0) return NEWER;
    if (JSON.stringify(from) !== JSON.stringify(to)) await writeAudit(tx, { actorId, action: "flag.rolled_out", targetType: "feature_flag", targetId: key, metadata: { from, to } });
    return { ok: true };
  });
}

/** Splits the people a flag reaches between versions, and turns the flag on for them. */
export async function startTest(db: Db, by: FlagChanger, { key, versions, metric, expects, days, percent, roles, seen }: StartTest, list = LOCKED_FLAGS): Promise<FlagResult> {
  if (!isKnown(key, list)) return NOT_LISTED;
  const refused = locked(key, by, list);
  if (refused) return refused;
  const { actorId } = by;
  return db.$transaction(async (tx) => {
    const where = await asSeen(tx, key, seen);
    const before = where && (await tx.featureFlag.findUnique({ where: { key }, select: STATE }));
    if (!before) return NEWER;
    const [from, to]: Rollout[] = [rolloutOf(before, list), { enabled: true, percent, roles }];
    // It holds the flag until this is done, so two people can't both start one.
    const { count } = await tx.featureFlag.updateMany({ where: { ...where, tests: { none: { stoppedAt: null } } }, data: { enabled: true, rolloutPercent: percent, roles, setWhileLocked: whileLocked(key, by, list) } });
    if (count === 0 && (await tx.flagTest.count({ where: { flagKey: key, stoppedAt: null } })) > 0) return { ok: false, status: 409, message: "This flag has a test already. Stop that one first." };
    if (count === 0) return NEWER;
    await tx.flagTest.create({ data: { flagKey: key, versions, metric, expects, endsAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000) } });
    if (JSON.stringify(from) !== JSON.stringify(to)) await writeAudit(tx, { actorId, action: "flag.rolled_out", targetType: "feature_flag", targetId: key, metadata: { from, to } });
    await writeAudit(tx, { actorId, action: "flag.test_started", targetType: "feature_flag", targetId: key, metadata: { versions, metric } });
    return { ok: true };
  });
}

/** Also for a flag that isn't in the code anymore, so that its test can end. Ends a test, and gives everyone the flag reaches the version that was picked. It says nothing about whom that is, so a locked flag that waits for staff still does. */
export async function stopTest(db: Db, by: FlagChanger, { key, test, pick }: StopTest, list = LOCKED_FLAGS): Promise<FlagResult> {
  const refused = locked(key, by, list);
  if (refused) return refused;
  return db.$transaction(async (tx) => {
    const open = await tx.flagTest.findFirst({ where: { id: test, flagKey: key, stoppedAt: null }, select: { versions: true } });
    if (!open) return { ok: false, status: 409, message: "That test was stopped already." };
    const versions = versionsSchema.safeParse(open.versions);
    if (![OFF, ...(versions.data ?? []).map((version) => version.key)].includes(pick)) return { ok: false, status: 409, message: "Pick one of the versions." };
    const { count } = await tx.flagTest.updateMany({ where: { id: test, stoppedAt: null }, data: { stoppedAt: new Date(), picked: pick } });
    if (count === 0) return { ok: false, status: 409, message: "That test was stopped already." };
    const flag = await tx.featureFlag.update({ where: { key }, data: { version: pick === OFF || pick === ON ? null : pick, ...(!whileLocked(key, by, list) && { setWhileLocked: false }) }, select: STATE });
    if (pick === OFF) {
      await tx.featureFlag.update({ where: { key }, data: { enabled: false }, select: { id: true } });
      await writeAudit(tx, { actorId: by.actorId, action: "flag.turned_off", targetType: "feature_flag", targetId: key, metadata: { from: rolloutOf(flag, list) } });
    }
    await writeAudit(tx, { actorId: by.actorId, action: "flag.test_stopped", targetType: "feature_flag", targetId: key, metadata: { picked: pick } });
    return { ok: true };
  });
}
