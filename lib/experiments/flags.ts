// Feature flags: switches staff turn on or off without a deploy, at /platform/flags (docs/experiments.md).
//
//   if (await isFlagEnabled(db, "showcase_new_layout", { personId, roles })) { ... }
//
// A flag that doesn't exist is off, and so is a locked one until staff set it. Rollout is stable per person: raising
// rolloutPercent from 10 to 50 keeps the first 10% and adds more.

import { readRuntimeEnv } from "../env";
import { countFlag } from "../observability/usage";
import type { Role } from "../roles";
import { inPercent } from "./bucket";
import { LOCKED_FLAGS } from "./locked-flags";

export type FlagRow = { key: string; enabled: boolean; rolloutPercent: number; roles: Role[]; setWhileLocked: boolean };

export type FlagStore = {
  featureFlag: {
    findUnique(args: {
      where: { key: string };
      select: { key: true; enabled: true; rolloutPercent: true; roles: true; setWhileLocked: true };
    }): Promise<FlagRow | null>;
  };
};

/** A flag goes by its setting. A locked one only does once staff made that setting, after it was locked. */
export const settingCounts = (flag: Pick<FlagRow, "key" | "setWhileLocked">, list = LOCKED_FLAGS) => !list.includes(flag.key) || flag.setWhileLocked;

/** Pure decision for one flag and one person. Logged-out visitors only get flags at 100% with no role filter. */
export async function flagAppliesTo(flag: FlagRow | null, who: { personId?: string | null; roles?: readonly Role[] }): Promise<boolean> {
  if (!flag || !flag.enabled || !settingCounts(flag)) return false;
  if (flag.roles.length > 0 && !who.roles?.some((role) => flag.roles.includes(role))) return false;
  if (flag.rolloutPercent >= 100) return true;
  if (!who.personId) return false;
  return inPercent(`flag:${flag.key}:${who.personId}`, flag.rolloutPercent);
}

/** Each check is counted for /platform/flags, as on or off and never for whom. */
export async function isFlagEnabled(
  db: FlagStore,
  key: string,
  who: { personId?: string | null; roles?: readonly Role[] },
): Promise<boolean> {
  const flag = await db.featureFlag.findUnique({
    where: { key },
    select: { key: true, enabled: true, rolloutPercent: true, roles: true, setWhileLocked: true },
  });
  const on = await flagAppliesTo(flag, who);
  countFlag((await readRuntimeEnv()).USAGE, key, on);
  return on;
}
