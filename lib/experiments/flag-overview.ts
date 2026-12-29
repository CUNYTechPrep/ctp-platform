// What /platform/flags shows: each flag, whom it's for, how often it was checked and when that changed. Counts only.
// Every fellow, TA and instructor reads this, so it never says who has a flag or who changed one.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { RuntimeEnv } from "../env";
import { readFlagCounts, type FlagUse } from "../observability/read-counts";
import { sampleFlagUses } from "../observability/sample";
import type { DashboardDays } from "../platform/days";
import { daysUntil, mayMakeUp } from "../platform/read";
import { ROLES, rolesOf } from "../roles";
import { FLAGS, isPractice } from "./flag-list";
import type { Rollout } from "./flag-rollout";
import { versionsSchema, type FlagTest } from "./flag-tests";
import { flagAppliesTo, settingCounts, whatItTurnsOn } from "./flags";
import { LOCKED_FLAGS } from "./locked-flags";

export type FlagMove = { at: Date; from: Rollout; to: Rollout };
export type FlagSeen = { key: string; description: string; /** Protected code uses it, so only staff with the permission change it. */ locked: boolean; /** It was on when it was locked, and it's off until staff set it. */ waits: boolean; rollout: Rollout; /** Null when nobody has changed it yet. */ updatedAt: Date | null; /** What everyone it reaches gets, when a test picked one. */ version: string | null; /** The open one. */ test: FlagTest | null; /** How many people have it now. */ reaches: number; uses: FlagUse[]; /** The newest first. */ moves: FlagMove[] };
export type FlagOverview = { flags: FlagSeen[]; /** Everyone with an open account. */ people: number; counts: "ok" | "sample" | "off" | "unavailable"; allDays: string[] };

const rollout = z.object({ enabled: z.boolean(), percent: z.number(), roles: z.array(z.enum(ROLES)) });
/** What flag-changes.ts writes. */
const moved = z.object({ from: rollout, to: rollout.optional() });
/** For each flag, so a busy one doesn't push out what happened to the others. */
const MOVES = 200;

export async function loadFlags(db: Db, env: RuntimeEnv, days: DashboardDays, now: Date, fetcher: typeof fetch = fetch): Promise<FlagOverview> {
  const set = await db.featureFlag.findMany({ select: { key: true, enabled: true, rolloutPercent: true, roles: true, setWhileLocked: true, updatedAt: true, version: true, tests: { where: { stoppedAt: null }, take: 1, select: { id: true, versions: true, endsAt: true } } } });
  const rows = [...new Set([...Object.keys(FLAGS), ...LOCKED_FLAGS])].sort().flatMap((key) => {
    const row = set.find((one) => one.key === key);
    if (!row && isPractice(key)) return [];
    return [row ?? { key, enabled: false, rolloutPercent: 0, roles: [], setWhileLocked: false, updatedAt: null, version: null, tests: [] }];
  });
  const people = await db.user.findMany({ where: { status: "ACTIVE" }, select: { id: true, role: true, extraRoles: true } });
  const allDays = daysUntil(days, now);
  const answer = rows.length === 0 ? { state: "ok" as const, uses: [] } : await readFlagCounts(env, days, fetcher);
  const made = answer.state === "off" && mayMakeUp(env);
  const flags = await Promise.all(
    rows.map(async (row): Promise<FlagSeen> => {
      const { key, rolloutPercent, roles, updatedAt, version, tests: [test] } = row;
      const enabled = row.enabled && settingCounts(row);
      const versions = versionsSchema.safeParse(test?.versions);
      const log = await db.auditLog.findMany({ where: { targetType: "feature_flag", targetId: key, action: { in: ["flag.rolled_out", "flag.turned_off"] } }, orderBy: { createdAt: "desc" }, take: MOVES, select: { metadata: true, createdAt: true } });
      const has = await Promise.all(people.map((person) => flagAppliesTo(row, { personId: person.id, roles: rolesOf(person) })));
      return {
        key,
        description: whatItTurnsOn(key),
        locked: LOCKED_FLAGS.includes(key),
        waits: row.enabled && !enabled,
        rollout: { enabled, percent: rolloutPercent, roles },
        updatedAt,
        version,
        test: test && versions.success ? { ...test, versions: versions.data } : null,
        reaches: has.filter(Boolean).length,
        uses: made ? sampleFlagUses(allDays, key, enabled ? rolloutPercent : 0) : answer.state === "ok" ? answer.uses.filter((use) => use.key === key) : [],
        moves: log.flatMap(({ metadata, createdAt }) => {
          const said = moved.safeParse(metadata);
          return said.success ? [{ at: createdAt, from: said.data.from, to: said.data.to ?? { ...said.data.from, enabled: false } }] : [];
        }),
      };
    }),
  );
  return { flags, people: people.length, counts: made ? "sample" : answer.state, allDays };
}
