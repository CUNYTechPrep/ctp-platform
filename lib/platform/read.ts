// What a card or a view can read (docs/platform-dashboard.md). They're counts only, without who did it.

import type { Db } from "@/lib/auth/store";
import { stringVar, type RuntimeEnv } from "@/lib/env";
import type { Measure } from "@/lib/observability/page-speed";
import { readCounts, type Counts, type Speed, type Use } from "@/lib/observability/read-counts";
import { readEventCounts, type EventCount } from "@/lib/observability/read-events";
import { readProblemCounts, type ProblemCount, type ProblemCounts } from "@/lib/observability/read-problems";
import { sampleCounts, sampleProblems } from "@/lib/observability/sample";
import { isSample } from "@/lib/staging/samples";
import type { DashboardDays } from "./days";
import { keep } from "./keep";

/** Cloudflare isn't connected, or doesn't answer. The card says so in its place. */
export class CantRead extends Error {
  constructor(readonly why: "off" | "unavailable") {
    super("The platform dashboard has nothing to read.");
  }
}

export type Read = {
  /** How many days the page is about, and each of them, like 2027-03-01. */
  days: DashboardDays;
  allDays: string[];
  /** How often each page was opened and each change was sent. `under` is where it starts, like "/homework". */
  uses: (under?: string) => Promise<Use[]>;
  /** How long they took. */
  speeds: (under?: string) => Promise<Speed[]>;
  /** How long pages took in the browser. `measure` is "firstContent", "mainContent" or "response". */
  browserSpeeds: (measure: Measure, under?: string) => Promise<Speed[]>;
  /** What was logged with logError(), by its name in lib/problems.ts. `under` is like "router.". Always the last seven days. */
  problems: (under?: string) => Promise<ProblemCount[]>;
  /** Product events, by day. `under` is like "core.profile.". */
  events: (under?: string) => Promise<EventCount[]>;
  /** For what your own tables know. Count with it, and don't show who. */
  db: Db;
};

/** Everything that this page reads, each thing once, whoever asks. */
export type Sources = { counts: () => Promise<Counts>; problems: () => Promise<ProblemCounts>; events: () => Promise<EventCount[]>; db: Db; days: DashboardDays; now: Date };

const once = <Value>(get: () => Promise<Value>) => {
  let value: Promise<Value> | undefined;
  return () => (value ??= get());
};

/** Made-up numbers are only for a computer where nothing is counted. On a deployed site, which has a name in wrangler.jsonc, they'd look real. */
export const mayMakeUp = (env: RuntimeEnv) => stringVar(env, "WORKER_NAME") === undefined;

export function openSources(db: Db, env: RuntimeEnv, days: DashboardDays, now: Date, fetcher: typeof fetch = fetch): Sources {
  const orSample = <Value extends { state: string }>(value: Value, sample: () => Value) => (value.state === "off" && mayMakeUp(env) ? sample() : value);
  // Whose settings the answer is for. A made-up person on staging has their own, in the same Worker.
  const whose = `${stringVar(env, "WORKER_NAME") ?? ""} ${isSample(env) ? "made-up" : "own"}`;
  return {
    db,
    days,
    now,
    counts: once(async () => orSample(await keep(`counts ${whose} ${days}`, () => readCounts(env, days, fetcher)), () => sampleCounts(daysUntil(days, now)))),
    problems: once(async () => orSample(await keep(`problems ${whose}`, () => readProblemCounts(env, now, fetcher)), sampleProblems)),
    events: once(() => readEventCounts(db, days, now)),
  };
}

export const daysUntil = (days: number, now: Date) => Array.from({ length: days }, (_, back) => new Date(now.getTime() - (days - 1 - back) * 86_400_000).toISOString().slice(0, 10));

/** /homework has /homework/week/[week] under it, and not /homeworks. */
const isUnder = (route: string, under: string) => under === "" || under === "/" || route === under || route.startsWith(under.endsWith("/") ? under : `${under}/`);

/** One card's own reader. `onSample` is called when it got made-up numbers. */
export function readerOf({ counts, problems, events, db, days, now }: Sources, onSample: () => void): Read {
  async function known<Value extends { state: string }>(from: Promise<Value>): Promise<Exclude<Value, { state: "off" | "unavailable" }>> {
    const value = await from;
    if (value.state === "off" || value.state === "unavailable") throw new CantRead(value.state);
    if (value.state === "sample") onSample();
    return value as Exclude<Value, { state: "off" | "unavailable" }>;
  }
  return {
    days,
    allDays: daysUntil(days, now),
    uses: async (under = "") => (await known(counts())).uses.filter(({ route }) => isUnder(route, under)),
    speeds: async (under = "") => (await known(counts())).speeds.filter(({ route }) => isUnder(route, under)),
    browserSpeeds: async (measure, under = "") => (await known(counts())).browser.filter((speed) => speed.measure === measure && isUnder(speed.route, under)),
    problems: async (under = "") => (await known(problems())).problems.filter(({ problem }) => problem.startsWith(under)),
    events: async (under = "") => (await events()).filter(({ name }) => name.startsWith(under)),
    db,
  };
}
