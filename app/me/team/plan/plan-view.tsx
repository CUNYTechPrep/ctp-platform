import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { OpensNext } from "@/components/standup/opens-next";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { AskAtStandup, Milestones, PlanNow, WeekOfWork } from "@/components/team-plan/plan-parts";
import { Button } from "@/components/ui/button";
import type { OwnPlan, PlanToRead, TeamPlan } from "@/lib/team-plan/service";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { TeamNotes } from "../standup/team-notes";

export type PlanTab = "milestones" | "weeks";
const LINK = "text-link underline underline-offset-4";
const NOTES = "Your team, and the TAs, instructors and staff of your track";

/** The team writes its notes here. */
function OwnStandup({ team: { id, week, standup }, of }: { team: OwnPlan; of: string }) {
  if (week === null) return null;
  return (
    <AdvancementCard id={`standup-${id}`} title={`Standup, Week ${week}${of}`} who={NOTES}>
      {standup?.opens && <OpensNext key={standup.opens.week} opens={standup.opens} shown={week} stay={`/me/team/plan?by=weeks&week=${week}`} />}
      {standup ? <TeamNotes key={week} team={standup} week={week} /> : <p className="text-muted-foreground">You can write it down from an hour before class.</p>}
      <p className="text-sm text-muted-foreground">
        The notes about you are on your advancement page too. <Link href="/docs/your-team#standup-notes" className={LINK}>About standup notes</Link>
      </p>
    </AdvancementCard>
  );
}

function StandupsToRead({ team: { id, week, people, stoodUp } }: { team: PlanToRead }) {
  if (week === null) return null;
  return (
    <AdvancementCard id={`standup-${id}`} title={`Standup, Week ${week}`} who="The team, and the TAs, instructors and staff of its track">
      {!stoodUp ? <p className="text-muted-foreground">That class is still ahead.</p> : (
        <ul className="divide-y divide-border">
          {people.map(({ name, standup }, index) => (
            <li key={index} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <p className="font-medium break-words">{name}</p>
              <StandupToRead standup={standup} name={name} />
            </li>
          ))}
        </ul>
      )}
    </AdvancementCard>
  );
}

function OneTeam({ team, tab, of, standup }: { team: TeamPlan; tab: PlanTab; of: string; standup: ReactNode }) {
  const { id, plan, work, week, repo } = team;
  return (
    <>
      {plan && tab === "weeks" ? (
        <AskAtStandup words={plan.words} />
      ) : plan ? (
        <AdvancementCard id={`now-${id}`} title={plan.week === null ? `The plan${of}` : `Before Week ${plan.week}'s class${of}`}>
          <PlanNow plan={plan} />
        </AdvancementCard>
      ) : (
        <p className="rounded-lg bg-muted p-4">{repo ? "The plan isn't here, because the team's repo doesn't have CTP's GitHub app." : "The plan isn't here, because the team doesn't have a repo on the platform yet."}</p>
      )}
      {tab === "milestones" && plan && (
        <AdvancementCard id={`milestones-${id}`} title={`By milestone${of}`}>
          <Milestones plan={plan} />
        </AdvancementCard>
      )}
      {tab === "weeks" && (
        <>
          {standup}
          {work && week !== null && (
            <AdvancementCard id={`work-${id}`} title={`What happened in Week ${week}${of}`}>
              <WeekOfWork work={work} />
            </AdvancementCard>
          )}
        </>
      )}
    </>
  );
}

function Tabs({ base, tab, teams }: { base: string; tab: PlanTab; teams: TeamPlan[] }) {
  // Two teams can be in two sections, with classes on days of their own.
  const weeks = [...new Set(teams.flatMap((team) => team.weeks))].sort((a, b) => b - a);
  const week = teams.find((team) => team.week !== null)?.week ?? null;
  return (
    <div className="grid gap-4">
      <Choice label="Show" of={[{ href: base, text: "Milestones", here: tab === "milestones" }, { href: `${base}?by=weeks`, text: "Weeks and standup", here: tab === "weeks" }]} />
      {tab === "weeks" && weeks.length > 1 && <Choice label="Week" of={weeks.map((one) => ({ href: `${base}?by=weeks&week=${one}`, text: `Week ${one}`, here: one === week }))} />}
    </div>
  );
}

/** What the TPM goes by, for everyone on the team: the plan by milestone, and each week with its standup. */
export function OwnPlanView({ frame, tab, teams }: { frame: DashboardFrameProps; tab: PlanTab; teams: OwnPlan[] }) {
  return (
    <DashboardFrame
      {...frame}
      title="Team plan"
      description="What's done, late and next, and what happened each week. It's what the TPM runs the week by, and anyone on the team can use it."
      actions={<Button asChild variant="outline"><Link href="/me/team">Back to your team</Link></Button>}
      who="Your team, and the TAs, instructors and staff of your track. The plan never says who did what."
    >
      <Tabs base="/me/team/plan" tab={tab} teams={teams} />
      {teams.map((team) => {
        const of = teams.length > 1 ? ` of ${team.name}` : "";
        return (
          <section key={team.id} aria-label={team.name} className="grid gap-8">
            <OneTeam team={team} tab={tab} of={of} standup={<OwnStandup team={team} of={of} />} />
          </section>
        );
      })}
    </DashboardFrame>
  );
}

/** One team's plan, for a TA, an instructor or staff. */
export function PlanToReadView({ frame, tab, team }: { frame: DashboardFrameProps; tab: PlanTab; team: PlanToRead }) {
  return (
    <DashboardFrame
      {...frame}
      title={`Plan of ${team.name}`}
      description={team.cohort}
      actions={<Button asChild variant="outline"><Link href="/me/teams/work">Who&apos;s doing what</Link></Button>}
      who="The team sees the same page, and so do the TAs, instructors and staff of its track."
    >
      <Tabs base={`/me/teams/work/${team.id}`} tab={tab} teams={[team]} />
      <div className="grid gap-8">
        <OneTeam team={team} tab={tab} of="" standup={<StandupsToRead team={team} />} />
      </div>
    </DashboardFrame>
  );
}
