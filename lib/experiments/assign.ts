// Experiment assignment and exposure (docs/experiments.md).
//
//   const assignment = await getAssignment(db, "core_profile_prompt", { personId, roles });
//   if (assignment.variant === "prompt") {
//     await logExposure(db, assignment);   // when the prompt is actually shown
//     ...
//   }
//
// - decideVariant is pure: holdout first, then traffic, then a weighted pick,
//   each from its own hash so they don't correlate.
// - getAssignment returns the stored variant when there is one, so a unit
//   keeps its variant even if weights change. Otherwise it stores the decision.
// - logExposure writes experiments.exposure.logged once per unit, the first time
//   the unit actually meets the experiment. Analyse by exposure, not assignment.

import { buildEventRow, type JsonObject } from "../events/record";
import type { Role } from "../roles";
import { inPercent, pickWeighted, unitInterval } from "./bucket";
import { HOLDOUT, findExperiment, type ExperimentDefinition } from "./registry";

export type Unit = { personId?: string | null; visitorId?: string | null; roles?: readonly Role[] };

export type Decision =
  | { enrolled: false; variant: string; reason: "not_running" | "not_eligible" | "outside_traffic" | "no_unit" }
  | { enrolled: true; variant: string; holdout: boolean };

export type Assignment = {
  experimentKey: string;
  unitType: "PERSON" | "VISITOR";
  unitId: string | null;
  /** The variant to show. Units not in the experiment get the control (first variant). */
  variant: string;
  enrolled: boolean;
  holdout: boolean;
  /** Variant config for parameter tests; the control's config when not enrolled or held out. */
  config: JsonObject;
};

function controlOf(definition: ExperimentDefinition) {
  return definition.variants[0];
}

function isLive(definition: ExperimentDefinition, now: Date): boolean {
  if (definition.status !== "running") return false;
  if (definition.startsAt && now < new Date(definition.startsAt)) return false;
  if (definition.endsAt && now >= new Date(definition.endsAt)) return false;
  return true;
}

function unitIdFor(definition: ExperimentDefinition, unit: Unit): string | null {
  return (definition.unit === "PERSON" ? unit.personId : unit.visitorId) || null;
}

/** Decides a unit's variant with no storage. Same inputs, same answer. */
export async function decideVariant(definition: ExperimentDefinition, unit: Unit, now = new Date()): Promise<Decision> {
  const control = controlOf(definition).key;
  if (!isLive(definition, now)) return { enrolled: false, variant: control, reason: "not_running" };
  const unitId = unitIdFor(definition, unit);
  if (!unitId) return { enrolled: false, variant: control, reason: "no_unit" };
  if (definition.unit === "PERSON" && definition.roles.length > 0 && !unit.roles?.some((role) => definition.roles.includes(role))) {
    return { enrolled: false, variant: control, reason: "not_eligible" };
  }
  if (await inPercent(`${definition.salt}:holdout:${unitId}`, definition.holdoutPercent)) {
    return { enrolled: true, variant: HOLDOUT, holdout: true };
  }
  if (!(await inPercent(`${definition.salt}:traffic:${unitId}`, definition.trafficPercent))) {
    return { enrolled: false, variant: control, reason: "outside_traffic" };
  }
  const point = await unitInterval(`${definition.salt}:variant:${unitId}`);
  return { enrolled: true, variant: pickWeighted(point, definition.variants), holdout: false };
}

/** The part of a Prisma client assignment needs. Works with both generated clients. */
export type AssignmentStore = {
  experimentAssignment: {
    findUnique(args: {
      where: { experimentKey_unitId: { experimentKey: string; unitId: string } };
      select: { variant: true; firstExposedAt: true };
    }): Promise<{ variant: string; firstExposedAt: Date | null } | null>;
    createMany(args: {
      data: { experimentKey: string; unitType: "PERSON" | "VISITOR"; unitId: string; variant: string }[];
      skipDuplicates: true;
    }): Promise<unknown>;
  };
};

function configFor(definition: ExperimentDefinition, variant: string): JsonObject {
  const found = definition.variants.find((v) => v.key === variant) ?? controlOf(definition);
  return { ...found.config };
}

/**
 * The unit's variant for an experiment. Stored on first enrolment, so it is
 * sticky. A stored variant that no longer exists (removed from the registry)
 * falls back to the control. An unknown key throws, so a typo fails in tests.
 */
export async function getAssignment(db: AssignmentStore, experimentKey: string, unit: Unit, now = new Date()): Promise<Assignment> {
  const definition = findExperiment(experimentKey);
  if (!definition) throw new Error(`Unknown experiment "${experimentKey}". Add it to lib/experiments/registry.ts.`);
  return assignWith(db, definition, unit, now);
}

/** getAssignment for a definition you already have (tests, scripts). */
export async function assignWith(
  db: AssignmentStore,
  definition: ExperimentDefinition,
  unit: Unit,
  now = new Date(),
): Promise<Assignment> {
  const experimentKey = definition.key;
  const unitId = unitIdFor(definition, unit);
  const base = { experimentKey, unitType: definition.unit, unitId };
  const decision = await decideVariant(definition, unit, now);

  if (!decision.enrolled || !unitId) {
    return { ...base, variant: decision.variant, enrolled: false, holdout: false, config: configFor(definition, decision.variant) };
  }

  const stored = await db.experimentAssignment.findUnique({
    where: { experimentKey_unitId: { experimentKey, unitId } },
    select: { variant: true, firstExposedAt: true },
  });
  let variant = stored?.variant;
  if (!variant) {
    await db.experimentAssignment.createMany({
      data: [{ experimentKey, unitType: definition.unit, unitId, variant: decision.variant }],
      skipDuplicates: true,
    });
    // Another request may have stored a different decision first (weights changed in between): read the winner.
    const winner = await db.experimentAssignment.findUnique({
      where: { experimentKey_unitId: { experimentKey, unitId } },
      select: { variant: true, firstExposedAt: true },
    });
    variant = winner?.variant ?? decision.variant;
  }
  const known = variant === HOLDOUT || definition.variants.some((v) => v.key === variant);
  const shown = known ? variant : controlOf(definition).key;
  return {
    ...base,
    variant: shown,
    enrolled: true,
    holdout: shown === HOLDOUT,
    config: configFor(definition, shown === HOLDOUT ? controlOf(definition).key : shown),
  };
}

/** The part of a Prisma client logExposure needs. */
export type ExposureStore = {
  experimentAssignment: {
    updateMany(args: {
      where: { experimentKey: string; unitId: string; firstExposedAt: null };
      data: { firstExposedAt: Date };
    }): Promise<{ count: number }>;
  };
  event: { create(args: { data: ReturnType<typeof buildEventRow> }): Promise<unknown> };
};

/**
 * Records that the unit actually met the experiment. Writes the exposure event
 * once per unit; later calls do nothing. Units that were not enrolled are skipped.
 * Returns true when this call wrote the exposure.
 */
export async function logExposure(db: ExposureStore, assignment: Assignment, now = new Date()): Promise<boolean> {
  if (!assignment.enrolled || !assignment.unitId) return false;
  const claimed = await db.experimentAssignment.updateMany({
    where: { experimentKey: assignment.experimentKey, unitId: assignment.unitId, firstExposedAt: null },
    data: { firstExposedAt: now },
  });
  if (claimed.count !== 1) return false;
  const isPerson = assignment.unitType === "PERSON";
  await db.event.create({
    data: buildEventRow("experiments.exposure.logged", {
      actorId: isPerson ? assignment.unitId : null,
      subjectId: assignment.experimentKey,
      occurredAt: now,
      properties: {
        experiment: assignment.experimentKey,
        variant: assignment.variant,
        unit: isPerson ? "person" : "visitor",
        ...(isPerson ? {} : { visitorId: assignment.unitId }),
      },
    }),
  });
  return true;
}
