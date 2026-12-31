import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { firstOf } from "@/lib/homework/page-access";
import { loadTeamNotes } from "@/lib/team-notes/service";
import { readerPlaces } from "@/lib/team-notes/week";
import { loadSprintToRead } from "@/lib/team-plan/sprints";

import { planSearch, type PlanSearch } from "../../../team/plan/search";
import { openNotes } from "../open-notes";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "A team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One team for whoever looks after it: its sprints, and every note about it. Each part is only there for someone who may read it. */
export default async function TeamToReadPage({ params, searchParams }: { params: Promise<{ team: string }>; searchParams: PlanSearch }) {
  const { team } = await params;
  const asked = await planSearch(searchParams);
  const { notes: shown, section, from, by } = await searchParams;
  const { data } = await openNotes(`/me/teams/work/${encodeURIComponent(team)}`, async (db, reader, now) => ({
    sprint: reader.who && (await loadSprintToRead(db, await readerPlaces(db, reader, now), { ...reader.who, id: reader.viewer.userId }, team, asked, now)),
    notes: await loadTeamNotes(db, reader, team, now),
  }));
  return data && (data.sprint || data.notes) ? <TeamView {...data} section={firstOf(section)} from={/^\d{1,2}$/.test(firstOf(from) ?? "") ? firstOf(from) : undefined} worried={firstOf(by) === "worried"} open={firstOf(shown) === "open"} /> : notFound();
}
