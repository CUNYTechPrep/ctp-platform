import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ROLE_BADGES } from "@/lib/badges/badges";
import { loadRolePage } from "@/lib/team-badges/role-badges";

import { openPage } from "../../../open-page";
import { RoleBadgeView } from "./role-badge-view";

export const metadata: Metadata = { title: "Team role | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** What helps with a role, what its badge takes, and how that's going for the one who has it. */
export default async function RoleBadgePage({ params }: { params: Promise<{ role: string }> }) {
  const { role: slug } = await params;
  const role = ROLE_BADGES.find((one) => one.toLowerCase() === slug) ?? notFound();
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadRolePage(db, userId, role, now));
  // Only a team without a project.
  if (data.teams.length === 0) notFound();
  return <RoleBadgeView frame={frame} page={data} />;
}
