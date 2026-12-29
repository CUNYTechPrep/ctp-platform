import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { OpensNext } from "@/components/standup/opens-next";
import { Button } from "@/components/ui/button";
import type { TeamStandup } from "@/lib/standup/service";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { TeamNotes } from "./team-notes";

/** The standup notes of someone's teams, one week at a time. For the people on the team. */
export function StandupView({ frame, teams }: { frame: DashboardFrameProps; teams: TeamStandup[] }) {
  // Two teams can be in two sections, and one of them can have had its class.
  const weeks = [...new Set(teams.flatMap((team) => team.weeks))].sort((a, b) => b - a);
  // With several teams their weeks can differ, so the address names one for each.
  const shown = teams.filter((team) => team.week !== null);
  const stay = shown.length === 0 ? null : `/me/team/standup?${teams.length === 1 ? `week=${shown[0]!.week}` : shown.map((team) => `on=${encodeURIComponent(`${team.id}.${team.week}`)}`).join("&")}`;
  const week = teams.find((team) => team.week !== null)?.week ?? null;
  return (
    <DashboardFrame
      {...frame}
      title="Standup"
      description="What everyone did, what's next, and what's in the way. Write it down while your team does its standup in class."
      actions={
        <Button asChild variant="outline">
          <Link href="/me/team">Back to your team</Link>
        </Button>
      }
      who={
        <>
          Your team reads these, and so do the TAs, instructors and CTP staff of your track. The notes about you are on your advancement page too.{" "}
          <Link href="/docs/your-team#standup-notes" className="text-link underline underline-offset-4">About standup notes</Link>
        </>
      }
    >
      {weeks.length > 1 && <Choice label="Week" of={weeks.map((one) => ({ href: `/me/team/standup?week=${one}`, text: `Week ${one}`, here: one === week }))} />}
      {teams.map((team) => (
        <AdvancementCard key={team.id} id={`standup-${team.id}`} title={team.week === null ? team.name : `${team.name}, Week ${team.week}`} who="Your team, and the TAs, instructors and staff of your track">
          {team.opens && <OpensNext key={team.opens.week} opens={team.opens} shown={team.week} stay={stay} />}
          {team.week !== null && team.week !== team.weeks[0] && (
            <p>
              These are the notes from Week {team.week}. <Link href={`/me/team/standup?week=${team.weeks[0]}`} className="text-link underline underline-offset-4">Open Week {team.weeks[0]}</Link>
            </p>
          )}
          {team.week === null ? !team.opens && <p className="text-muted-foreground">The first one opens an hour before your first class.</p> : <TeamNotes key={team.week} team={team} week={team.week} />}
        </AdvancementCard>
      ))}
    </DashboardFrame>
  );
}
