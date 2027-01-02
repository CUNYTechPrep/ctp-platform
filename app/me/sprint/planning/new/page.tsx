import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loadNewIssue } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";

import { openSprint, type TeamSearch } from "../../../team/open-team";
import { planSearch } from "../../search";
import { NewIssueView } from "./new-issue-view";

export const metadata: Metadata = { title: "New issue | Planning | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function NewIssuePage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, loaded } = await openSprint(searchParams, async (db, { userId, roles, now, team }) => ((await getPublisher()) !== null && (await isFlagEnabled(db, "pick_work", { personId: userId, roles })) ? loadNewIssue(db, userId, team.id, now) : null));
  // It can't be added here. Planning has the way to GitHub, and a team without one goes on to its own page.
  if (!loaded) redirect(`/me/sprint/planning?${new URLSearchParams({ team: page.team.id })}`);
  const { sprint } = await planSearch(searchParams);
  const kept = new URLSearchParams({ ...(sprint !== null && { sprint: String(sprint) }), ...(page.teams.length > 1 && { team: page.team.id }) });
  return <NewIssueView frame={page.frame} page={loaded} back={{ href: `/me/sprint/planning${kept.size > 0 ? `?${kept}` : ""}`, text: "Planning", called: "Planning" }} />;
}
