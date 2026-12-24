// A practice experiment for the Data teams, with a known answer.
//
// The seed pretends the fake fellows were in "practice_profile_prompt": 10%
// held out, the rest split between control and prompt. After exposure, a
// fellow gets a planted profile save within two weeks with probability 25% on
// control or holdout and 40% on prompt. The seed's background profile saves
// (fake-events.ts) add noise on top, so a correct analysis finds a smaller
// lift than 15 points, and with about 60 fellows the interval is wide. That is
// the lesson: check the sample size before trusting a difference.
// The key is not in lib/experiments/registry.ts: nothing in the app reads it.

import { buildEventRow } from "../events/record";
import { createRandom } from "./fake-people";
import { SEED_EVENT_PREFIX } from "./fake-events";

export const PRACTICE_EXPERIMENT = "practice_profile_prompt";
export const PRACTICE_RATES = { control: 0.25, prompt: 0.4, holdout: 0.25 } as const;

type Fellow = { userId: string; profileId: string; visibility: "PUBLIC" | "PLATFORM" | "PRIVATE"; skillCount: number; hasBio: boolean; hasLinkedin: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;

export function generatePracticeExperiment(fellows: readonly Fellow[], options: { end: Date; seed?: number }) {
  const random = createRandom(options.seed ?? 7);
  const windowStart = options.end.getTime() - 42 * DAY_MS;
  const assignments: { experimentKey: string; unitType: "PERSON"; unitId: string; variant: string; assignedAt: Date; firstExposedAt: Date }[] = [];
  const events: (ReturnType<typeof buildEventRow> & { id: string })[] = [];

  fellows.forEach((fellow, index) => {
    const roll = random();
    const variant = roll < 0.1 ? "holdout" : roll < 0.55 ? "control" : "prompt";
    const exposedAt = new Date(windowStart + Math.floor(random() * 28 * DAY_MS));
    assignments.push({ experimentKey: PRACTICE_EXPERIMENT, unitType: "PERSON", unitId: fellow.userId, variant, assignedAt: exposedAt, firstExposedAt: exposedAt });
    const id = (suffix: string) => `${SEED_EVENT_PREFIX}practice-${String(index).padStart(4, "0")}-${suffix}`;
    events.push({
      id: id("exposure"),
      ...buildEventRow("experiments.exposure.logged", {
        actorId: fellow.userId,
        subjectId: PRACTICE_EXPERIMENT,
        occurredAt: exposedAt,
        properties: { experiment: PRACTICE_EXPERIMENT, variant, unit: "person" },
      }),
    });
    if (random() < PRACTICE_RATES[variant as keyof typeof PRACTICE_RATES]) {
      events.push({
        id: id("outcome"),
        ...buildEventRow("core.profile.updated", {
          actorId: fellow.userId,
          subjectId: fellow.profileId,
          occurredAt: new Date(exposedAt.getTime() + Math.floor(random() * 14 * DAY_MS)),
          properties: {
            visibility: fellow.visibility,
            skillCount: fellow.skillCount,
            hasBio: fellow.hasBio,
            hasLinkedin: fellow.hasLinkedin,
          },
        }),
      });
    }
  });

  return { assignments, events };
}
