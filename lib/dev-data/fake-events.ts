// Sample product events for the dev database, so the Data teams have
// something to query before the platform has real traffic. Every row goes
// through buildEventRow, so the sample data follows the same catalog and
// naming rules as real events. Pure: prisma/seed.ts writes the rows.

import { buildEventRow } from "../events/record";
import type { Role } from "../roles";
import { createRandom } from "./fake-people";

export type SeededPerson = {
  userId: string;
  profileId: string;
  role: Role;
  visibility: "PUBLIC" | "PLATFORM" | "PRIVATE";
  skillCount: number;
  hasBio: boolean;
  hasLinkedin: boolean;
  usesGithub: boolean;
};

/** Seed event ids start with this, so the seed can replace its own rows and nothing else. */
export const SEED_EVENT_PREFIX = "seed-event-";
const DAY_MS = 24 * 60 * 60 * 1000;

export function generateFakeEvents(people: readonly SeededPerson[], options: { end: Date; days?: number; seed?: number }) {
  const random = createRandom(options.seed ?? 42);
  const days = options.days ?? 56;
  const start = options.end.getTime() - days * DAY_MS;
  const at = () => new Date(start + Math.floor(random() * days * DAY_MS));
  const rows: (ReturnType<typeof buildEventRow> & { id: string })[] = [];
  const push = (row: ReturnType<typeof buildEventRow>) => {
    rows.push({ id: `${SEED_EVENT_PREFIX}${String(rows.length + 1).padStart(5, "0")}`, ...row });
  };

  const signedIn = people.filter((p) => p.role !== "GUEST");
  for (const person of signedIn) {
    const signIns = 2 + Math.floor(random() * (person.role === "FELLOW" ? 14 : 5));
    for (let i = 0; i < signIns; i += 1) {
      push(
        buildEventRow("core.user.signed_in", {
          actorId: person.userId,
          subjectId: person.userId,
          occurredAt: at(),
          properties: { method: person.usesGithub ? "github" : "magic_link", role: person.role },
        }),
      );
    }
    const updates = Math.floor(random() * 4);
    for (let i = 0; i < updates; i += 1) {
      push(
        buildEventRow("core.profile.updated", {
          actorId: person.userId,
          subjectId: person.profileId,
          occurredAt: at(),
          properties: {
            visibility: person.visibility,
            skillCount: person.skillCount,
            hasBio: person.hasBio,
            hasLinkedin: person.hasLinkedin,
          },
        }),
      );
    }
  }

  // Profile views: mostly of public profiles, some by logged-out visitors.
  const viewable = people.filter((p) => p.visibility !== "PRIVATE");
  const views = viewable.length * 6;
  for (let i = 0; i < views && viewable.length > 0; i += 1) {
    const profile = viewable[Math.floor(random() * viewable.length)];
    const loggedOut = profile.visibility === "PUBLIC" && random() < 0.45;
    const viewer = loggedOut ? null : signedIn[Math.floor(random() * signedIn.length)];
    if (viewer && viewer.userId === profile.userId) continue;
    push(
      buildEventRow("core.profile.viewed", {
        actorId: viewer?.userId ?? null,
        subjectId: profile.profileId,
        occurredAt: at(),
        properties: { viewerRole: viewer?.role ?? null },
      }),
    );
  }

  return rows.sort((a, b) => (a.occurredAt?.getTime() ?? 0) - (b.occurredAt?.getTime() ?? 0));
}
