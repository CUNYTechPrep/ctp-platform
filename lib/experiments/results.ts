// What came of each experiment and each A/B test of a flag, for /platform/experiments. Counts only, from the same view as the Data
// teams have, so a version shows up once five people's days are over. Server only.

import type { Db } from "../auth/store";
import { EVENT_CATALOG, type EventName } from "../events/catalog";
import { experimentOf, versionsSchema, type FlagTest } from "./flag-tests";
import { compare, type Compared } from "./compare";
import { EXPERIMENTS, HOLDOUT, type ExperimentDefinition } from "./registry";

/** Days after someone first met it. The view has 7, 14 and 28. */
export const RESULT_DAYS = 7;

export type VersionResult = { key: string; /** The share it should get, in percent. */ planned: number | null; /** How many people met it. */ people: number; /** Of the ones whose days are over. Null with fewer than five. */ result: { people: number; did: number } | null; /** Next to the first version. */ compared: Compared | null };
export type ExperimentSeen = { key: string; /** The flag it's a test of. */ flag: string | null; /** While it's open. */ test: FlagTest | null; expects: string; metric: { name: string; about: string }; state: "draft" | "running" | "over" | "stopped"; startedAt: Date | null; endsAt: Date | null; stoppedAt: Date | null; picked: string | null; versions: VersionResult[] };

type Row = { experiment_key: string; variant: string; event_name: string; people: number; did: number };
const SHOWN = 50;

const stateOf = (now: Date, { status, endsAt }: { status: ExperimentDefinition["status"]; endsAt: Date | null }): ExperimentSeen["state"] => (status === "running" && endsAt && endsAt <= now ? "over" : status);
const about = (name: string) => ({ name, about: EVENT_CATALOG[name as EventName]?.description ?? "" });
const share = (weight: number, all: readonly { weight: number }[]) => Math.round((100 * weight) / all.reduce((total, one) => total + one.weight, 0));

/** The running ones first, then the newest. */
export async function loadExperiments(db: Db, now: Date): Promise<ExperimentSeen[]> {
  const tests = await db.flagTest.findMany({ orderBy: { startedAt: "desc" }, take: SHOWN, select: { id: true, flagKey: true, versions: true, metric: true, expects: true, startedAt: true, endsAt: true, stoppedAt: true, picked: true } });
  const all = [
    ...tests.flatMap((test) => {
      const versions = versionsSchema.safeParse(test.versions);
      if (!versions.success) return [];
      const { flagKey, metric, expects, startedAt, endsAt, stoppedAt, picked } = test;
      return [{ key: experimentOf(test.id), flag: flagKey, test: stoppedAt ? null : { id: test.id, versions: versions.data, endsAt }, expects, metric, state: stateOf(now, { status: stoppedAt ? "stopped" : "running", endsAt }), startedAt, endsAt, stoppedAt, picked, versions: versions.data }];
    }),
    ...(EXPERIMENTS as readonly ExperimentDefinition[]).map(({ key, hypothesis, primaryMetric, status, startsAt, endsAt, holdoutPercent, variants }) => ({
      key, flag: null, test: null, expects: hypothesis, metric: primaryMetric, state: stateOf(now, { status, endsAt: endsAt ? new Date(endsAt) : null }), startedAt: startsAt ? new Date(startsAt) : null, endsAt: endsAt ? new Date(endsAt) : null, stoppedAt: null, picked: null,
      versions: [...variants.map((variant) => ({ key: variant.key, weight: variant.weight })), ...(holdoutPercent > 0 ? [{ key: HOLDOUT, weight: 0 }] : [])],
    })),
  ];
  const keys = all.map(({ key }) => key);
  const met = await db.experimentAssignment.groupBy({ by: ["experimentKey", "variant"], where: { experimentKey: { in: keys }, firstExposedAt: { not: null } }, _count: { _all: true } });
  const rows = await db.$queryRaw<Row[]>`
    SELECT experiment_key, variant, event_name, people::int AS people, people_with_event::int AS did
      FROM analytics.experiment_results
     WHERE experiment_key = ANY(${keys}) AND days = ${RESULT_DAYS}`;
  const RANK = { running: 0, over: 0, draft: 2, stopped: 1 };
  return all
    .map(({ versions, metric, ...one }): ExperimentSeen => {
      const resultOf = (version: string) => {
        const row = rows.find((each) => each.experiment_key === one.key && each.variant === version && each.event_name === metric);
        if (row) return { people: row.people, did: row.did };
        // The view leaves out an event that nobody did yet.
        const others = rows.find((each) => each.experiment_key === one.key && each.variant === version);
        return others ? { people: others.people, did: 0 } : null;
      };
      const first = resultOf(versions[0]!.key);
      return {
        ...one,
        metric: about(metric),
        versions: versions.map(({ key, weight }, at) => {
          const result = resultOf(key);
          return { key, planned: weight > 0 ? share(weight, versions) : null, people: met.find((each) => each.experimentKey === one.key && each.variant === key)?._count._all ?? 0, result, compared: at > 0 && first && result ? compare(first, result) : null };
        }),
      };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state] || (b.startedAt?.getTime() ?? 0) - (a.startedAt?.getTime() ?? 0));
}
