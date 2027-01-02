import type { Metadata } from "next";

import type { TeamSearch } from "../../../team/open-team";
import { openPlanning } from "../open-planning";
import { RolesPage } from "../planning-steps";

export const metadata: Metadata = { title: "Roles of the sprint | Sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningRolesPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openPlanning(searchParams, async () => null);
  return <RolesPage {...page} />;
}
