import { describe, expect, it } from "vitest";
import { PRACTICE_EXPERIMENT, generatePracticeExperiment } from "./fake-experiment";

const fellows = Array.from({ length: 2000 }, (_, i) => ({
  userId: `u${i}`,
  profileId: `p${i}`,
  visibility: "PLATFORM" as const,
  skillCount: 3,
  hasBio: true,
  hasLinkedin: false,
}));

describe("generatePracticeExperiment", () => {
  const { assignments, events } = generatePracticeExperiment(fellows, { end: new Date("2026-12-21T00:00:00Z") });

  it("assigns every fellow once with one exposure each", () => {
    expect(assignments).toHaveLength(fellows.length);
    expect(events.filter((e) => e.name === "experiments.exposure.logged")).toHaveLength(fellows.length);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  it("plants a lift for the prompt variant", () => {
    const converted = new Set(events.filter((e) => e.name === "core.profile.updated").map((e) => e.actorId));
    const rate = (variant: string) => {
      const group = assignments.filter((a) => a.variant === variant);
      return group.filter((a) => converted.has(a.unitId)).length / group.length;
    };
    expect(rate("prompt") - rate("control")).toBeGreaterThan(0.08);
    expect(assignments.every((a) => a.experimentKey === PRACTICE_EXPERIMENT)).toBe(true);
  });
});
