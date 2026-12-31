import { expect, it } from "vitest";

import { onTeams } from "./on-teams";

/** The database as `onTeams` asks it. */
const answers = (rows: object[]) => ({ teamMember: { findMany: async () => rows } }) as unknown as Parameters<typeof onTeams>[0];
const joinedAt = new Date("2027-02-01T15:00:00Z");
const place = { semesterId: "spring", track: "WEB_DEV" } as const;

it("leaves out a team that was deleted while it was reading", async () => {
  const gone = { userId: "ana", joinedAt, leftAt: null, team: null };
  const here = { userId: "ben", joinedAt, leftAt: null, team: { noProject: true } };
  const found = await onTeams(answers([gone, here]), place, ["ana", "ben"]);
  expect([...found.keys()]).toEqual(["ben"]);
  expect(found.get("ben")).toEqual({ any: joinedAt, noProject: joinedAt });
});
