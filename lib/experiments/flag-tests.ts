// A/B tests of a feature flag: what one is made of, and which version someone gets. For the page and the server, so nothing here
// reads anything. docs/experiments.md has the rules.

import { z } from "zod";

import { EVENT_CATALOG, type EventName } from "../events/catalog";
import { ROLES } from "../roles";
import type { ExperimentDefinition } from "./registry";
import { FLAG_KEY, seenSchema } from "./flag-rollout";

export const ON = "on";
/** Without the feature. */
export const OFF = "off";
export type FlagVersion = { key: string; /** In percent. */ weight: number };
export type FlagTest = { id: string; versions: FlagVersion[]; endsAt: Date };

export const MAX_VERSIONS = 5;
export const TEST_DAYS = [14, 28, 56] as const;
/** What people do themselves, so a version can change it. */
export const TEST_METRICS = (Object.keys(EVENT_CATALOG) as EventName[]).filter((name) => name !== "experiments.exposure.logged" && name !== "core.email.requested");
const VERSION = /^[a-z][a-z0-9_]{0,29}$/;

export const versionsSchema = z
  .array(z.object({ key: z.string().regex(VERSION, "Name a version with small letters, digits and _."), weight: z.number().int().min(1).max(99) }).strict())
  .min(2)
  .max(MAX_VERSIONS)
  .refine((versions) => new Set(versions.map(({ key }) => key)).size === versions.length, "Give each version a name of its own.")
  .refine((versions) => versions.every(({ key }) => key !== "holdout"), "Call that version something else.")
  .refine((versions) => versions.some(({ key }) => key !== OFF) && versions.reduce((all, { weight }) => all + weight, 0) === 100, "The shares have to add up to 100%.");

export const startTestSchema = z
  .object({
    key: z.string().regex(FLAG_KEY),
    versions: versionsSchema,
    metric: z.enum(TEST_METRICS as [EventName, ...EventName[]]),
    expects: z.string().trim().min(10, "Say what you expect to happen, and why.").max(300, "Keep it under 300 characters."),
    days: z.union(TEST_DAYS.map((days) => z.literal(days)) as [z.ZodLiteral<14>, z.ZodLiteral<28>, z.ZodLiteral<56>]),
    /** Who's in it, like a rollout. */
    percent: z.number().int().min(1).max(100),
    roles: z.array(z.enum(ROLES)).max(ROLES.length).transform((roles) => ROLES.filter((role) => roles.includes(role))),
    seen: seenSchema,
  })
  .strict();
export type StartTest = z.infer<typeof startTestSchema>;
/** The test, and the version that everyone the flag reaches gets from now on. */
export const stopTestSchema = z.object({ key: z.string().regex(FLAG_KEY), test: z.string().min(1).max(64), pick: z.string().regex(VERSION) }).strict();
export type StopTest = z.infer<typeof stopTestSchema>;

/** "off 50%, on 50%". */
export const splitInWords = (versions: readonly FlagVersion[]) => versions.map(({ key, weight }) => `${key} ${weight}%`).join(", ");

/** The name of a test in the experiment tables. */
export const experimentOf = (testId: string) => `flag_${testId}`;

/**
 * The test as an experiment, so that it's assigned and counted like the ones in the registry. After its end the split stays as it was
 * until someone picks a version, so `over` leaves the end out.
 */
export const asExperiment = ({ id, versions, endsAt }: FlagTest, over = false): ExperimentDefinition => ({
  key: experimentOf(id),
  owner: "",
  hypothesis: "",
  primaryMetric: "",
  unit: "PERSON",
  roles: [],
  status: "running",
  ...(!over && { endsAt: endsAt.toISOString() }),
  holdoutPercent: 0,
  trafficPercent: 100,
  salt: experimentOf(id),
  variants: versions.map(({ key, weight }) => ({ key, weight, description: "" })) as unknown as ExperimentDefinition["variants"],
});
