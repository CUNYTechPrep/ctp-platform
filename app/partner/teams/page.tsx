import type { Metadata } from "next";

import { requireRole, viewerOf, withViewer } from "@/lib/auth/session";
import { teamsOfPartner } from "@/lib/teams/service";

import { PartnerTeamsView } from "./partner-teams-view";

export const metadata: Metadata = { title: "Your teams | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// For an EPL partner, and only the teams staff linked them to. The address picks nothing.
export default async function PartnerTeamsPage() {
  const viewer = viewerOf(await requireRole("/partner/teams", "EPL_PARTNER"))!;
  return <PartnerTeamsView teams={await withViewer((_session, db) => teamsOfPartner(db, viewer))} />;
}
