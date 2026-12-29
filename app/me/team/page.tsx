import type { Metadata } from "next";

import { canBrainstorm } from "@/lib/brainstorm/service";
import { loadOwnTeams } from "@/lib/team-badges/service";

import { openPage } from "../open-page";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Your team | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage() {
  const { data, frame } = await openPage("/me/team", async (db, { seenBy, userId, reader, now }) => ({ teams: await loadOwnTeams(db, seenBy, now), brainstorm: await canBrainstorm(db, { userId, roles: reader.roles }, now) }));
  return <TeamView frame={frame} {...data} />;
}
