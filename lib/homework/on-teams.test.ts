import { expect, it } from "vitest";

import type { Db } from "../auth/store";
import { onTeams } from "./on-teams";

it("leaves out a team that was deleted while it was reading", async () => {
  const joinedAt = new Date(Date.UTC(2027, 1, 5));
  const stays = [{ userId: "ana", joinedAt, leftAt: null, team: null }, { userId: "ben", joinedAt, leftAt: null, team: { noProject: false } }];
  const db = { teamMember: { findMany: async () => stays } } as unknown as Pick<Db, "teamMember">;
  expect([...(await onTeams(db, { semesterId: "spring", track: "WEB_DEV" }, ["ana", "ben"])).keys()]).toEqual(["ben"]);
});
