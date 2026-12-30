import { Circle, CircleCheck } from "lucide-react";
import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { ProjectLinks } from "@/components/ctp/project-links";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { AllBadges } from "@/components/team-badges/team-badges";
import type { TeamProgress } from "@/lib/team-badges/service";
import { HOMEWORK, TEAM_BADGES } from "@/lib/team-badges/sets";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { MilestoneCard, WhoDoesWhat } from "./milestone-card";

/** Who's done with this week's homework. It has only that: never what's open, or that something was late or excused. */
function ThisWeek({ team: { id, name, week, people, badges }, of }: { team: TeamProgress; of: string }) {
  const has = people.filter(({ done }) => done !== null);
  const done = has.filter((person) => person.done).length;
  const earned = badges.some((one) => one.badge === HOMEWORK && one.week === week);
  if (week === null || has.length === 0) return null;
  return (
    <AdvancementCard id={`week-${id}`} title={`Week ${week} homework${of}`} who="Everyone on the team now">
      <p>{done} of {has.length} complete.</p>
      <ul aria-label={`Week ${week} homework of ${name}`} className="grid divide-y divide-border">
        {has.map((person, index) => (
          <li key={person.profile ?? index} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={person.name} image={person.image} /></span>
            <span className="min-w-0 flex-1 break-words">
              {person.profile ? <AppLink href={person.profile} className="text-link underline underline-offset-4">{person.name}</AppLink> : person.name}
              {person.you && <span className="text-muted-foreground"> (you)</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
              {person.done ? <CircleCheck className="size-5 text-primary" aria-hidden="true" /> : <Circle className="size-5 text-muted-foreground" aria-hidden="true" />}
              {person.done ? "Complete" : "Not yet"}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        {earned ? `The team has the Week ${week} homework badge.` : `The team gets the Week ${week} homework badge when everyone is complete.`}
        {done < has.length && " Someone might need a hand. Explain it or work side by side, and leave the code to them."}
      </p>
    </AdvancementCard>
  );
}

/** The teams someone is on, for the people on them: who's done with this week's homework, and what the team earned. */
export function TeamView({ frame, teams }: { frame: DashboardFrameProps; teams: TeamProgress[] }) {
  const only = teams.length === 1 ? teams[0]! : null;
  return (
    <DashboardFrame
      {...frame}
      title={only ? only.name : "Your teams"}
      description={only ? [only.project, only.cohort].filter(Boolean).join(". ") : undefined}
      actions={<></>}
      who={
        <>
          Only the people on your team can open this page. They see what&apos;s yours on GitHub and whether you&apos;re done with this week&apos;s homework, and never your homework itself.{" "}
          <Link href="/docs/your-team#what-teammates-see-of-your-homework" className="text-link underline underline-offset-4">What teammates see</Link>
        </>
      }
    >
      {teams.map((team) => {
        // With one team its name is the title of the page.
        const of = only ? "" : ` of ${team.name}`;
        const parts = (
          <>
            <ProjectLinks team={team.name} projectUrl={team.projectUrl} repoUrl={team.repoUrl} />
            <MilestoneCard team={team} of={of} />
            <WhoDoesWhat team={team} of={of} />
            <ThisWeek team={team} of={of} />
            {!team.noProject && <><p>
              <Link href="/me/team/roles" className="font-medium text-link underline underline-offset-4">
                Who has which role{of}
              </Link>
              , for every sprint of the semester.
            </p>
            <p>
              <Link href="/me/team/plan" className="font-medium text-link underline underline-offset-4">
                The plan{of}
              </Link>
              : what&apos;s done, late and next, by milestone.
            </p>
            <p>
              <Link href="/me/team/plan?by=weeks" className="font-medium text-link underline underline-offset-4">
                Week by week{of}
              </Link>
              , with the standup notes of every class.
            </p></>}
            <AdvancementCard id={`badges-${team.id}`} title={`Team badges${of}`} who="Everyone who can open All teams">
              {team.badges.length === 0 ? <p className="text-muted-foreground">{team.noProject ? "None yet. The first one comes when everyone is done with a week's homework." : "None yet. The first one comes when the team finishes a week's milestone, or everyone is done with a week's homework."}</p> : <AllBadges set={TEAM_BADGES[team.track]!} team={team.name} badges={team.badges} streak={team.streak} />}
            </AdvancementCard>
          </>
        );
        return only ? (
          <div key={team.id} className="grid gap-8">{parts}</div>
        ) : (
          <section key={team.id} aria-label={team.name} className="grid gap-8">
            <p className="font-heading text-2xl font-semibold">{team.name}<span className="block font-sans text-base font-normal text-muted-foreground">{[team.project, team.cohort].filter(Boolean).join(". ")}</span></p>
            {parts}
          </section>
        );
      })}
    </DashboardFrame>
  );
}
