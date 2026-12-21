// Every experiment on the platform, defined in code so each one is reviewed in
// a PR before it reaches anyone (docs/experiments.md).
//
// Data teams may run any experiment they design: A/B, A/B/n, parameter tests
// (each variant carries config), holdouts, staged ramps by traffic share. To
// add one, add an entry here with a hypothesis, a primary metric from the event
// catalog, and an end date, and get the module's staff stakeholder to approve
// the PR. Assignments are stored (experiment_assignments), so changing weights
// later never moves someone who was already assigned.

import type { Role } from "../roles";

export type ExperimentStatus = "draft" | "running" | "stopped";

export type VariantDefinition = {
  /** snake_case. "holdout" is reserved. */
  key: string;
  /** Relative weight. 50/50 and 1/1 mean the same. */
  weight: number;
  description: string;
  /** Values the module reads for this variant (parameter tests). Keep it JSON. */
  config?: Record<string, string | number | boolean | null>;
};

export type ExperimentDefinition = {
  /** snake_case, starts with the module: events_reminder_timing. */
  key: string;
  /** Team that owns it, for example "Friday Data team". */
  owner: string;
  /** What you expect and why, in one or two sentences. */
  hypothesis: string;
  /** Catalogued event name the analysis is judged on. */
  primaryMetric: string;
  /** Who is assigned: signed-in people, or logged-out visitors by cookie id. */
  unit: "PERSON" | "VISITOR";
  /** Only these roles are eligible (PERSON experiments). Empty means everyone signed in. */
  roles: readonly Role[];
  status: ExperimentStatus;
  /** Optional window. Outside it, nobody is assigned and everyone gets the default. */
  startsAt?: string;
  endsAt?: string;
  /** 0 to 100: share of eligible units kept out of every variant and logged as "holdout". */
  holdoutPercent: number;
  /** 0 to 100: share of the rest who enter the experiment. Use it to ramp up. */
  trafficPercent: number;
  /** Change it to reshuffle when restarting an experiment. */
  salt: string;
  /** The first variant is the control and the default for everyone not in the experiment. */
  variants: readonly VariantDefinition[];
};

export const HOLDOUT = "holdout";

export const EXPERIMENTS = [
  {
    key: "core_profile_prompt",
    owner: "Core and Admin",
    hypothesis:
      "Fellows who see a short prompt listing the empty parts of their profile complete their profile more often within two weeks.",
    primaryMetric: "core.profile.updated",
    unit: "PERSON",
    roles: ["FELLOW"],
    status: "draft",
    holdoutPercent: 10,
    trafficPercent: 100,
    salt: "core_profile_prompt-1",
    variants: [
      { key: "control", weight: 1, description: "No prompt." },
      { key: "prompt", weight: 1, description: "A card on /me listing empty profile fields.", config: { maxFields: 3 } },
    ],
  },
] as const satisfies readonly ExperimentDefinition[];

export type ExperimentKey = (typeof EXPERIMENTS)[number]["key"];

const KEY = /^[a-z][a-z0-9_]*$/;

/** Problems with a definition, as sentences. Empty when it is valid. Tested for every entry. */
export function problemsWith(definition: ExperimentDefinition): string[] {
  const problems: string[] = [];
  if (!KEY.test(definition.key)) problems.push("key must be snake_case");
  if (definition.variants.length < 2) problems.push("needs at least two variants");
  const keys = definition.variants.map((v) => v.key);
  if (new Set(keys).size !== keys.length) problems.push("variant keys must be unique");
  if (keys.includes(HOLDOUT)) problems.push(`"${HOLDOUT}" is reserved`);
  for (const variant of definition.variants) {
    if (!KEY.test(variant.key)) problems.push(`variant ${variant.key} must be snake_case`);
    if (!(variant.weight > 0)) problems.push(`variant ${variant.key} needs a positive weight`);
  }
  for (const [name, value] of [
    ["holdoutPercent", definition.holdoutPercent],
    ["trafficPercent", definition.trafficPercent],
  ] as const) {
    if (!(value >= 0 && value <= 100)) problems.push(`${name} must be between 0 and 100`);
  }
  if (definition.startsAt && Number.isNaN(Date.parse(definition.startsAt))) problems.push("startsAt is not a date");
  if (definition.endsAt && Number.isNaN(Date.parse(definition.endsAt))) problems.push("endsAt is not a date");
  if (definition.unit === "VISITOR" && definition.roles.length > 0) problems.push("VISITOR experiments cannot filter by role");
  if (!definition.hypothesis.trim()) problems.push("needs a hypothesis");
  return problems;
}

export function findExperiment(key: string): ExperimentDefinition | undefined {
  return (EXPERIMENTS as readonly ExperimentDefinition[]).find((e) => e.key === key);
}
