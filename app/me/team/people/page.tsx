import type { Metadata } from "next";

import { openTeam, type TeamSearch } from "../open-team";
import { PeoplePage } from "../team-view";

export const metadata: Metadata = { title: "People | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnPeoplePage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openTeam(searchParams, async () => null);
  return <PeoplePage {...page} />;
}
