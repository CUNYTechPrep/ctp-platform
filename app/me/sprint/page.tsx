import type { Metadata } from "next";

import { openSprint, type TeamSearch } from "../team/open-team";
import { SprintPage } from "./sprint-view";

export const metadata: Metadata = { title: "Sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnSprintPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openSprint(searchParams, async () => null);
  return <SprintPage {...page} />;
}
