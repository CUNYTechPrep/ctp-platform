// Feature flags: switches fellows and staff turn on or off without a deploy, at /platform/flags (docs/experiments.md).
//
//   if (await isFlagEnabled(db, "showcase_new_layout", { personId, roles })) { ... }
//   const layout = await flagVersion(db, "showcase_new_layout", { personId, roles }); // "off", "on", or a version of a test
//
// Every flag is in flag-list.ts. One that nobody turned on yet is off, and so is a locked one until staff set it. Rollout is stable per person: raising
// rolloutPercent from 10 to 50 keeps the first 10% and adds more. While a flag has an A/B test, the people it reaches
// are split between the versions, and asking counts them in it.

import { readRuntimeEnv } from "../env";
import { logError } from "../observability/log";
import { countFlag } from "../observability/usage";
import type { Role } from "../roles";
import { assignWith, decideVariant, logExposure, type AssignmentStore, type ExposureStore } from "./assign";
import { inPercent } from "./bucket";
import { OFF, ON, asExperiment, versionsSchema, type FlagTest } from "./flag-tests";
import { FLAGS, isListed, type FlagKey } from "./flag-list";
import { LOCKED_FLAGS } from "./locked-flags";

export type FlagRow = { key: string; enabled: boolean; rolloutPercent: number; roles: Role[]; setWhileLocked: boolean };
type Who = { personId?: string | null; roles?: readonly Role[] };

const OPEN_TEST = { where: { stoppedAt: null }, take: 1, select: { id: true, versions: true, endsAt: true } } as const;
type FullRow = FlagRow & { version: string | null; tests: { id: string; versions: unknown; endsAt: Date }[] };
export type FlagStore = AssignmentStore & ExposureStore & {
  featureFlag: {
    findUnique(args: {
      where: { key: string };
      select: { key: true; enabled: true; rolloutPercent: true; roles: true; setWhileLocked: true; version: true; tests: typeof OPEN_TEST };
    }): Promise<FullRow | null>;
  };
};

/** A locked flag goes by its setting once staff made that setting, after it was locked. Any other one does while it's in flag-list.ts. */
export const settingCounts = (flag: Pick<FlagRow, "key" | "setWhileLocked">, list = LOCKED_FLAGS) => (list.includes(flag.key) ? flag.setWhileLocked : isListed(flag.key));

/** A locked flag can be missing from the list. It still shows and changes, so staff can turn it off. */
export const whatItTurnsOn = (key: string): string => (isListed(key) ? FLAGS[key] : "It's locked, and it isn't in lib/experiments/flag-list.ts.");

/** Pure decision for one flag and one person. Logged-out visitors only get flags at 100% with no role filter. */
export async function flagAppliesTo(flag: FlagRow | null, who: Who): Promise<boolean> {
  if (!flag || !flag.enabled || !settingCounts(flag)) return false;
  if (flag.roles.length > 0 && !who.roles?.some((role) => flag.roles.includes(role))) return false;
  if (flag.rolloutPercent >= 100) return true;
  if (!who.personId) return false;
  return inPercent(`flag:${flag.key}:${who.personId}`, flag.rolloutPercent);
}

/** Someone's version in an open test. It's the same each time, and before the end it's also written down that they met it. */
async function versionInTest(db: FlagStore, test: FlagTest, personId: string | null | undefined, now: Date): Promise<string> {
  // Nobody without an account is in a test. They get what the others are compared with.
  if (!personId) return test.versions[0]!.key;
  const { variant } = await decideVariant(asExperiment(test, true), { personId }, now);
  if (test.endsAt <= now) return variant;
  try {
    await logExposure(db, await assignWith(db, asExperiment(test), { personId }, now), now);
  } catch (error) {
    // The page matters more than the count.
    logError("flags.test.not_counted", {}, error);
  }
  return variant;
}

/** Which version of a feature someone gets: "off", "on", or the name of a version from a test. */
export async function flagVersion(db: FlagStore, key: FlagKey, who: Who, now = new Date()): Promise<string> {
  const flag = await db.featureFlag.findUnique({ where: { key }, select: { key: true, enabled: true, rolloutPercent: true, roles: true, setWhileLocked: true, version: true, tests: OPEN_TEST } });
  let version = OFF;
  if (flag && (await flagAppliesTo(flag, who))) {
    const [test] = flag.tests;
    const versions = test && versionsSchema.safeParse(test.versions);
    version = test && versions?.success ? await versionInTest(db, { ...test, versions: versions.data }, who.personId, now) : (flag.version ?? ON);
  }
  countFlag((await readRuntimeEnv()).USAGE, key, version !== OFF);
  return version;
}

/** Whether someone gets the feature, in any version. Each check is counted for /platform/flags, as on or off and never for whom. */
export const isFlagEnabled = async (db: FlagStore, key: FlagKey, who: Who): Promise<boolean> => (await flagVersion(db, key, who)) !== OFF;
