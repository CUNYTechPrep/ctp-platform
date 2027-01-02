import type { Metadata } from "next";

import { canAddIssue } from "@/lib/brainstorm/service";
import { getPublisher } from "@/lib/github/write";

import type { TeamSearch } from "../../team/open-team";
import { loadWork } from "./load-work";
import { openPlanning } from "./open-planning";
import { WorkPage } from "./planning-steps";

export const metadata: Metadata = { title: "Planning | Sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, loaded } = await openPlanning(searchParams, async (db, about) => ({
    work: await loadWork(db, about),
    // Without the app's key nothing can be written, so the button opens GitHub.
    adds: (await getPublisher()) !== null && (await canAddIssue(db, about, about.team.id, about.now)),
  }));
  return <WorkPage {...page} {...loaded} />;
}
