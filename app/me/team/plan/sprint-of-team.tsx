import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, More, READING } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { OpensNext } from "@/components/standup/opens-next";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { Burndown, SizeKey } from "@/components/team-plan/burndown";
import { BacklogTable, IssuesCard } from "@/components/team-plan/issues-card";
import { TakenCard } from "@/components/team-plan/taken-card";
import { SITS } from "@/components/team-plan/pick-role";
import { Row, Rows } from "@/components/team-plan/plan-parts";
import { PlanNudge, PlanWarnings, SplitLarge } from "@/components/team-plan/plan-warnings";
import { ReopenSprint, SprintRead } from "@/components/team-plan/sprint-writer";
import { Button } from "@/components/ui/button";
import { shortClassTime } from "@/lib/homework/weeks";
import { weeksInWords } from "@/lib/team-badges/board";
import { featuresOf, largeIn, type SprintWork } from "@/lib/team-plan/sprint";
import { pointsIn } from "@/lib/team-plan/sizes";
import type { OwnSprint, SprintClosed, TeamSprintPage, WeekNotes } from "@/lib/team-plan/sprints";
import { cn } from "@/lib/utils";

import { Choice } from "../../teams/choice";
import { TeamNotes } from "../standup/team-notes";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
/** What someone on the team has that a reader doesn't. */
type Own = Pick<OwnSprint, "people"> & { /** Of the team, in a repo that it shares. */ labels?: string[]; /** They plan with more than one team. */ several?: boolean };
const roleLink = (id: string) => `/me/team/roles/${id.toLowerCase()}`;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="font-heading text-lg font-semibold">{title}</h3>
    {children}
  </section>
);

/** Where the sprint is, and what comes next, in a line. */
function StateLine({ team: { stage, ends, open, hasRetro, canStart, needs, starts, late }, own }: { team: TeamSprintPage; own: boolean }) {
  const words =
    stage === "plan" ? (late ? "It starts as soon as every role has someone." : `${canStart && !needs ? "Nobody has to press start: it" : "It"} starts by itself ${starts ? `at class on ${shortClassTime(starts)}` : "at its first class"}${needs ? ", once every role has someone" : ""}.`)
    : open.retro ? <>In progress. {!own ? "The team can finish it now." : hasRetro ? "Look back with your team, and then finish it." : "You can finish it with your team now."}</>
    : `In progress. ${own ? "You" : "The team"} can finish it from an hour before class${ends ? ` on ${SHORT_DAY.format(ends)}` : ", the last one of the sprint"}.`;
  return <p className="text-sm text-muted-foreground">{words}</p>;
}

const FIRST = 5;
/** What the team may do later. The first few, so a long one doesn't push the sprint away. */
export const Backlog = ({ work: { backlog }, plans }: { work: SprintWork; /** The reader is on the team, and a sprint is open to plan. */ plans: boolean }) =>
  backlog.length > 0 && (
    <Part title="Backlog">
      <p className="text-sm text-muted-foreground">For later, so nobody has to say when.{plans && " To do one in this sprint, give it the milestone of one of its weeks on GitHub."}</p>
      <Rows label="Backlog">{backlog.slice(0, FIRST).map((one) => <Row key={one.number} {...one} note={one.note ?? undefined} />)}</Rows>
      {backlog.length > FIRST && <More text={`Show the ${backlog.length - FIRST} others`}><Rows label="The rest of the Backlog">{backlog.slice(FIRST).map((one) => <Row key={one.number} {...one} note={one.note ?? undefined} />)}</Rows></More>}
    </Part>
  );

const holderIn = (holder: TeamSprintPage["roles"][number]["holder"]) => holder && `${holder.name}${holder.member ? "" : " (not on the team now)"}`;
/** Who has each role, on one line where there's room. Only the team can open the pages that help with one. */
export const RolesInWords = ({ team: { roles, out }, links }: { team: Pick<TeamSprintPage, "roles" | "out">; links: boolean }) => (
  <dl aria-label="Roles" className="flex flex-wrap gap-x-6 gap-y-1">
    {roles.map(({ id, name, holder }) => (
      <div key={id} className="flex gap-1.5">
        <dt className="text-muted-foreground">{links ? <Link href={roleLink(id)} className={LINK}>{name}</Link> : name}</dt>
        <dd className="min-w-0 break-words">{holderIn(holder) ?? "Nobody yet"}</dd>
      </div>
    ))}
    {out.map(({ id, holder }) => holder && (
      <div key={id} className="flex gap-1.5">
        <dt className="text-muted-foreground">{SITS}</dt>
        <dd className="min-w-0 break-words">{holderIn(holder)}</dd>
      </div>
    ))}
  </dl>
);

/** Without the app there's nothing from GitHub. A partner's repo never has it, so its team doesn't hear that something is missing. */
export const NoApp = ({ team: { partner } }: { team: TeamSprintPage }) => (partner ? null : <p className="rounded-lg bg-muted p-4">Your milestones show up here once the team&apos;s repo has CTP&apos;s GitHub app. Ask CTP staff how to add it, and pick only this repo. Do it before you plan your first week. <AppLink href="/docs/your-team#your-milestone" className={LINK}>More about milestones</AppLink></p>);

/** For the plan: how much is in each week, and where to change it. */
export function Milestones({ work: { url, weeks } }: { work: SprintWork }) {
  return (
    <Part title="Milestones">
      <Rows label="Milestones">
        {weeks.map(({ week, url: milestone, features, others }) => (
          <li key={week} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
            <span>Week {week}: {features.length + others.length === 0 ? "nothing planned yet" : `${some(features.length + others.length, "issue")}, ${some(pointsIn([...features, ...others]), "point")}`}</span>
            <AppLink href={milestone ?? `${url}/milestones`} className={LINK}>{milestone ? `Open Week ${week} on GitHub` : `Make Week ${week} on GitHub`}</AppLink>
          </li>
        ))}
      </Rows>
      <SizeKey />
    </Part>
  );
}

/** How much is left, next to a steady pace. */
export const PointsLeft = ({ team: { id, work, stage } }: { team: TeamSprintPage }) =>
  work && stage !== "plan" && (work.burndown || featuresOf(work).length > 0) ? (
    <AdvancementCard id={`points-${id}`} title="Points left" wide>
      {work.burndown ? <Burndown data={work.burndown} /> : <p>Every feature of this sprint was done before it started.</p>}
      {work.weeks.some(({ others }) => others.length > 0) && <p className="text-sm text-muted-foreground">Only features count here. This sprint also has bugs, chores or docs.</p>}
    </AdvancementCard>
  ) : null;

const Notes = ({ of: { week, people } }: { of: WeekNotes }) => (
  <ul aria-label={`Standup of Week ${week}`} className="divide-y divide-border">
    {people.map(({ name, standup }, index) => (
      <li key={index} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
        <p className="font-medium break-words">{name}</p>
        <StandupToRead standup={standup} name={name} />
      </li>
    ))}
  </ul>
);

/** The team writes in the notes of one class at a time, on a page of their own. Everyone else reads the newest, and the ones before it are folded. */
export function Standups({ team: { id, stage, notes, ask, starts, sprint }, own }: { team: TeamSprintPage; own?: Pick<OwnSprint, "standup"> & { several: boolean } }) {
  const [newest, ...older] = notes;
  const week = own ? own.standup?.week : newest?.week;
  const at = (query: Record<string, string>) => `/me/team/standup?${new URLSearchParams({ ...query, ...(own?.several && { team: id }) })}`;
  return (
    <AdvancementCard id={`standup-${id}`} title={week ? `Standup notes, Week ${week}` : "Standup notes"}>
      {ask && <p className="rounded-lg bg-muted p-4"><span className="font-medium">Ask at standup:</span> {ask}</p>}
      {own && notes.length > 1 && <Choice label="Weeks" of={notes.map((one) => ({ href: at({ sprint: String(sprint), week: String(one.week) }), text: `Week ${one.week}`, here: one.week === week }))} />}
      {stage !== "finished" && own?.standup?.opens && <OpensNext key={own.standup.opens.week} opens={own.standup.opens} shown={week ?? null} stay={at({ week: String(week) })} next={at({ week: String(own.standup.opens.week) })} />}
      {!newest ? <p className="text-muted-foreground">{own ? "You can write them" : "The team can write them"} from an hour before class{starts && `, on ${shortClassTime(starts)}`}.</p> : own?.standup ? <TeamNotes key={own.standup.week} team={own.standup} week={own.standup.week!} /> : <Notes of={newest} />}
      {!own && older.map((one) => <More key={one.week} text={`Week ${one.week}`}><Notes of={one} /></More>)}
      {own && <p className="text-sm text-muted-foreground">The notes about you are on your advancement page too. <Link href="/docs/your-team#standup-notes" className={LINK}>About standup notes</Link></p>}
    </AdvancementCard>
  );
}

const Finished = ({ closed: { at, by, features } }: { closed: SprintClosed }) => (
  <p>
    {by ?? "Someone on the team"} finished it on {DAY.format(at)}{features ? (features.all === 0 ? ", with no features planned." : `, with ${features.done} of ${some(features.all, "feature")} done.`) : "."}
    {features && features.left.length > 0 && ` Left: ${new Intl.ListFormat("en").format(features.left.map((number) => `#${number}`))}.`}
  </p>
);

const TryNow = ({ text }: { text: string }) => <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {text}</p>;

const Goal = ({ text, none }: { text: string | undefined; none: string }) => <p className="text-lg break-words whitespace-pre-wrap">{text || <span className="text-muted-foreground">{none}</span>}</p>;

/** The sprint in one card: its goal, who has which role, and where it is. Without `own` someone only reads it. */
function SprintCard({ team, own, reopens }: { team: TeamSprintPage; own?: Own; reopens: boolean }) {
  const { id, sprint, weeks, stage, plan, retro, hasRetro, tryNow, work, closed, open, coming, needs } = team;
  const title = `Sprint ${sprint}, ${weeksInWords(weeks)}`;
  /** A page of the plan. The address only has the team for someone with more than one. */
  const planAt = (step = "") => `/me/team/planning${step}?${new URLSearchParams({ sprint: String(sprint), ...(own?.several && { team: id }) })}`;
  const picked = team.roles.some(({ holder }) => holder) || team.out.some(({ holder }) => holder);
  const roles = <RolesInWords team={team} links={own !== undefined} />;
  if (coming)
    return (
      <AdvancementCard id={`plan-${id}`} title={title}>
        <p>{own ? "You plan" : "The team plans"} this sprint in class{coming.opens && ` on ${SHORT_DAY.format(coming.opens)}`}.{!team.partner && " Until then, ideas go in the Backlog."}</p>
        {plan && <><p>Someone wrote this down before.{own && " It stays, and it's in the boxes once you plan."}</p><SprintRead part="plan" written={plan} /></>}
        {(!own || picked) && <Part title="Roles">{roles}</Part>}
        {!work && <NoApp team={team} />}
      </AdvancementCard>
    );
  if (stage === "plan")
    return (
      <AdvancementCard id={`plan-${id}`} title={`Plan ${title}`}>
        {own && <p>{team.northStar.text ? "Look at your North Star again. Is it still true?" : "You don't have a North Star yet. Write it on this page, or start without one."}</p>}
        {own ? (
          <>
            <Goal text={plan?.text.goal} none="No goal is written down yet." />
            {roles}
            {needs && <p>{needs}</p>}
            {!work && <NoApp team={team} />}
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild><Link href={planAt()}>Plan the sprint</Link></Button>
              <p>{needs ? <Link href={planAt("/roles")} className={LINK}>Fill the roles</Link> : <Link href={planAt("/start")} className={LINK}>See if you&apos;re ready to start</Link>}</p>
            </div>
          </>
        ) : (
          <>
            {tryNow && <TryNow text={tryNow} />}
            <SprintRead part="plan" written={plan} />
            <Part title="Roles">{roles}{needs && <p>{needs}</p>}</Part>
            {!work && <NoApp team={team} />}
          </>
        )}
        <StateLine team={team} own={own !== undefined} />
      </AdvancementCard>
    );
  if (stage === "finished" && closed)
    return (
      <AdvancementCard id={`finished-${id}`} title={title}>
        <Goal text={plan?.text.goal} none="No goal was written down." />
        {roles}
        <Finished closed={closed} />
        {reopens && <ReopenSprint teamId={id} sprint={sprint} hasRetro={hasRetro} />}
        {retro && <Part title="Retro"><SprintRead part="retro" written={retro} /></Part>}
      </AdvancementCard>
    );
  return (
    <AdvancementCard id={`goal-${id}`} title={title}>
      <Goal text={plan?.text.goal} none="No goal is written down." />
      {roles}
      <StateLine team={team} own={own !== undefined} />
      {!work && <NoApp team={team} />}
      {own && open.retro && <Button asChild className="w-fit"><Link href={`/me/team/finish?${new URLSearchParams({ sprint: String(sprint), ...(own.several && { team: id }) })}`}>Finish the sprint</Link></Button>}
      {own ? (
        <p><Link href={planAt()} className={LINK}>{open.plan ? "Change the plan or the roles" : "The whole plan, and the roles"}</Link></p>
      ) : (plan || tryNow) && (
        <More text="The whole plan">{tryNow && <TryNow text={tryNow} />}<SprintRead part="plan" written={plan} /></More>
      )}
    </AdvancementCard>
  );
}

/** What's in the way before the sprint starts, for whoever reads it here. The team has it on the plan's own pages, and the first part here too. */
const BeforeItStarts = ({ team, own }: { team: TeamSprintPage; own: boolean }) =>
  team.work && (own ? <PlanWarnings waits={team.waits} writes /> : (
    <AdvancementCard id={`work-${team.id}`} title="Work">
      <Milestones work={team.work} />
      {largeIn(team.work).length > 0 && <SplitLarge features={largeIn(team.work)} />}
      {team.nudge && <PlanNudge nudge={team.nudge} />}
      <PlanWarnings waits={team.waits} writes={false} />
    </AdvancementCard>
  ));

const Wide = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn("grid min-w-0 empty:hidden lg:col-span-full", className)}>{children}</div>;

/** One sprint of one team, and only the stage it's in. `beside` goes next to the sprint, where there's room. Without `own` someone only reads it, and gets the standup notes and the Backlog here too. */
export function SprintOfTeam({ team, own, beside, reopens = false }: { team: TeamSprintPage; own?: Own; beside?: ReactNode; /** They're staff of its track. */ reopens?: boolean }) {
  const { id, name, sprint, stage, retro, work, open, notes, coming } = team;
  const pick = own && open.plan ? `/me/team/planning/work?${new URLSearchParams({ sprint: String(sprint), ...(own.several && { team: id }) })}` : undefined;
  return (
    <section aria-label={name} data-sprint={sprint} data-wide="" className={`grid gap-8 ${READING}`}>
      <div data-wide="" className={`grid gap-8 lg:gap-x-6 ${beside ? "lg:grid-cols-2" : ""}`}>
        {/* On a phone the sprint and its issues are first. */}
        {beside && <div className="grid min-w-0 max-lg:order-1">{beside}</div>}
        <SprintCard team={team} own={own} reopens={reopens} />
        {stage === "plan" && !coming && <Wide><BeforeItStarts team={team} own={own !== undefined} /></Wide>}
        {stage !== "plan" && <><Wide><IssuesCard team={team} people={own?.people} labels={own?.labels} pick={pick} /></Wide><Wide className="max-lg:order-2"><PointsLeft team={team} /></Wide></>}
      </div>
      {!own && stage !== "finished" && <TakenCard id={`taken-${id}`} taken={team.taken} />}
      {!own && stage !== "finished" && work && work.backlog.length > 0 && <AdvancementCard id={`backlog-${id}`} title="Backlog"><BacklogTable work={work} /></AdvancementCard>}
      {!own && stage === "progress" && <Standups team={team} />}
      {!own && stage !== "progress" && notes.length > 0 && <More text={stage === "plan" ? "Standup notes before the sprint" : "Standup notes"}>{notes.map((one) => <Part key={one.week} title={`Week ${one.week}`}><Notes of={one} /></Part>)}</More>}
      {!own && stage === "progress" && retro && <AdvancementCard id={`retro-${id}`} title="Retro"><SprintRead part="retro" written={retro} /></AdvancementCard>}
    </section>
  );
}
