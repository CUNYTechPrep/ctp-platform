import type { Metadata } from "next";

import { openSprint, type TeamSearch } from "../../team/open-team";
import { StandupPage } from "../sprint-view";

export const metadata: Metadata = { title: "Standup | Sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnStandupPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openSprint(searchParams, async () => null);
  return <StandupPage {...page} />;
}
