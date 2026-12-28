// Feature flags: switches staff turn on or off without a deploy, at /platform/flags (docs/experiments.md).
//
//   if (await isFlagEnabled(db, "showcase_new_layout", { personId, roles })) { ... }
//
// A flag that doesn't exist is off. Rollout is stable per person: raising
// rolloutPercent from 10 to 50 keeps the first 10% and adds more.

import { readRuntimeEnv } from "../env";
import { countFlag } from "../observability/usage";
import type { Role } from "../roles";
import { inPercent } from "./bucket";

export type FlagRow = { key: string; enabled: boolean; rolloutPercent: number; roles: Role[] };

export type FlagStore = {
  featureFlag: {
    findUnique(args: {
      where: { key: string };
      select: { key: true; enabled: true; rolloutPercent: true; roles: true };
    }): Promise<FlagRow | null>;
  };
};

/** Pure decision for one flag and one person. Logged-out visitors only get flags at 100% with no role filter. */
export async function flagAppliesTo(flag: FlagRow | null, who: { personId?: string | null; roles?: readonly Role[] }): Promise<boolean> {
  if (!flag || !flag.enabled) return false;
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
    select: { key: true, enabled: true, rolloutPercent: true, roles: true },
  });
  const on = await flagAppliesTo(flag, who);
  countFlag((await readRuntimeEnv()).USAGE, key, on);
  return on;
}
