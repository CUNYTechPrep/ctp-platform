import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loadNewIssue } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";

import { openTeam, type TeamSearch } from "../../open-team";
import { planSearch } from "../../plan/search";
import { NewIssueView } from "./new-issue-view";

export const metadata: Metadata = { title: "New issue | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function NewIssuePage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, more } = await openTeam(searchParams, async (db, { userId, roles, now, team }) => ((await getPublisher()) !== null && (await isFlagEnabled(db, "pick_work", { personId: userId, roles })) ? loadNewIssue(db, userId, team.id, now) : null));
  const team = new URLSearchParams({ team: page.team.id });
  // It can't be added here. The Backlog has the way to GitHub, and a team without one goes on to its first page.
  if (!more) redirect(`/me/team/backlog?${team}`);
  const [{ from }, { sprint }] = await Promise.all([searchParams, planSearch(searchParams)]);
  const kept: Record<string, string> = page.teams.length > 1 ? { team: page.team.id } : {};
  const back = from === "plan" ? { href: `/me/team/planning/work?${new URLSearchParams({ ...(sprint !== null && { sprint: String(sprint) }), ...kept })}`, text: "Planning", called: "Planning" } : { href: `/me/team/backlog?${new URLSearchParams(kept)}`.replace(/\?$/, ""), text: "Backlog", called: "the Backlog" };
  return <NewIssueView frame={page.frame} page={more} back={back} />;
}
