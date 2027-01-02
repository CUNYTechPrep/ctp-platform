import type { Metadata } from "next";

import type { TeamSearch } from "../../open-team";
import { openPlanning } from "../open-planning";
import { RolesPage } from "../planning-steps";

export const metadata: Metadata = { title: "Roles of the sprint | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningRolesPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openPlanning("/roles", searchParams, async () => null);
  return <RolesPage {...page} />;
}
