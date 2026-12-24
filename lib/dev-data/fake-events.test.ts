import { describe, expect, it } from "vitest";
import { SEED_EVENT_PREFIX, generateFakeEvents, type SeededPerson } from "./fake-events";

const people: SeededPerson[] = Array.from({ length: 10 }, (_, i) => ({
  userId: `u${i}`,
  profileId: `p${i}`,
  role: i === 9 ? "GUEST" : i < 6 ? "FELLOW" : "MENTOR",
  visibility: i % 3 === 0 ? "PUBLIC" : i % 3 === 1 ? "PLATFORM" : "PRIVATE",
  skillCount: i,
  hasBio: i % 2 === 0,
  hasLinkedin: false,
  usesGithub: i < 8,
}));
const end = new Date("2026-12-21T12:00:00Z");

describe("generateFakeEvents", () => {
  const rows = generateFakeEvents(people, { end });

  it("is the same for the same input", () => {
    expect(generateFakeEvents(people, { end })).toEqual(rows);
  });

  it("gives every row a unique seed id", () => {
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const row of rows) expect(row.id.startsWith(SEED_EVENT_PREFIX)).toBe(true);
  });

  it("keeps every event inside the window and in time order", () => {
    const start = end.getTime() - 56 * 24 * 60 * 60 * 1000;
    let last = 0;
    for (const row of rows) {
      const t = row.occurredAt?.getTime() ?? 0;
      expect(t).toBeGreaterThanOrEqual(start);
      expect(t).toBeLessThanOrEqual(end.getTime());
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });

  it("never records a guest signing in, a view of a private profile, or a self-view", () => {
    expect(rows.filter((r) => r.name === "core.user.signed_in" && r.actorId === "u9")).toEqual([]);
    const privateProfiles = new Set(people.filter((p) => p.visibility === "PRIVATE").map((p) => p.profileId));
    const views = rows.filter((r) => r.name === "core.profile.viewed");
    expect(views.length).toBeGreaterThan(0);
    for (const view of views) {
      expect(privateProfiles.has(view.subjectId ?? "")).toBe(false);
      expect(`p${(view.actorId ?? "u-").slice(1)}`).not.toBe(view.subjectId);
    }
  });
});
