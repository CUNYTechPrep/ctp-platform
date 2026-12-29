import type { Metadata } from "next";

import { loadTeamRoles } from "@/lib/team-badges/roles";

import { openPage } from "../../open-page";
import { RolesView } from "./roles-view";

export const metadata: Metadata = { title: "Team roles | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamRolesPage() {
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadTeamRoles(db, userId, now));
  return <RolesView frame={frame} teams={data} />;
}
