import { Circle, CircleCheck, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageTabs } from "@/components/ctp/page-tabs";
import { BacklogTable } from "@/components/team-plan/issues-card";
import { PickRole, SITS, type Has } from "@/components/team-plan/pick-role";
import { WorkToPick } from "@/components/team-plan/pick-work";
import { PlanNudge, PlanWarnings, SplitLarge } from "@/components/team-plan/plan-warnings";
import { SharedBacklog } from "@/components/team-plan/shared-backlog";
import { KeepSprint, PlanStep, SprintDesk, SprintRead, StartButton } from "@/components/team-plan/sprint-writer";
import { TakenCard } from "@/components/team-plan/taken-card";
import { Button } from "@/components/ui/button";
import { formUrl } from "@/lib/brainstorm/draft";
import type { SharedPage } from "@/lib/brainstorm/shared";
import { shortClassTime } from "@/lib/homework/weeks";
import { weeksInWords } from "@/lib/team-badges/board";
import { readyToStart, type Ready } from "@/lib/team-plan/ready";
import { largeIn } from "@/lib/team-plan/sprint";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import type { DashboardFrameProps } from "../../dashboard-frame";
import { othersSee, TRACK_SEES } from "../../team/team-view";
import { Sprints } from "../plan-view";
import { Milestones, NoApp, RolesInWords } from "../sprint-of-team";
import { SprintFrame, type SprintPageProps } from "../sprint-view";
import { Board } from "./board";
import type { Work } from "./load-work";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });

const PAGES = [
  { id: "work", text: "Goal and work", path: "/me/sprint/planning" },
  { id: "roles", text: "Roles", path: "/me/sprint/planning/roles" },
  { id: "start", text: "Start", path: "/me/sprint/planning/start" },
  { id: "all", text: "All teams", path: "/me/sprint/planning/all-teams" },
] as const;
type PageId = (typeof PAGES)[number]["id"];
type PlanStepId = Exclude<PageId, "all">;
/** Nothing of a partner's repo is here, so that team has no work to pick. */
const textOf = (id: PageId, { partner }: OwnSprint) => (id === "work" && partner ? "Goal" : PAGES.find((one) => one.id === id)!.text);

export type PlanPageProps = SprintPageProps & { /** Another team has the same repo, so there's a page with the issues of all of them. */ shares?: boolean };

/** Where a step is. The team is only in it for someone who has more than one. */
const addressIn = ({ sprint: { sprint }, team, teams }: Pick<PlanPageProps, "sprint" | "team" | "teams">) => (page: PageId) =>
  `${PAGES.find((one) => one.id === page)!.path}?${new URLSearchParams({ sprint: String(sprint), ...(teams.length > 1 && { team: team.id }) })}`;
/** Another step, to go to from this one. */
const stepOf = (props: PlanPageProps, step: PlanStepId) => ({ href: addressIn(props)(step), text: textOf(step, props.sprint) });
const Tabs = ({ of, current }: { of: PlanPageProps; current: PageId }) => (
  <PageTabs label="Pages of Planning" pages={PAGES.filter(({ id }) => id !== "all" || of.shares).map(({ id }) => ({ url: addressIn(of)(id), title: textOf(id, of.sprint) }))} current={addressIn(of)(current)} />
);

/** For a team that shares its repo. */
const OTHERS_SEE = "Under All teams, the teams that share your repo see which issues you have.";

/** The steps of planning a sprint have the same frame: which sprint, its classes, and the other steps. */
function PlanFrame({ step, who, wide, backlog, children, ...page }: PlanPageProps & Pick<DashboardFrameProps, "wide"> & { step: PlanStepId; /** When it isn't who sees the rest of the plan. */ who?: ReactNode; /** What's for later, for a sprint that they can't plan yet. */ backlog?: ReactNode; children: ReactNode }) {
  const { sprint: team, teams } = page;
  const { id, sprint, weeks, stage, starts, ends, tpm, plan, retro, open, coming } = team;
  const { path } = PAGES.find((one) => one.id === step)!;
  const classes = starts && ends && (starts.getTime() === ends.getTime() ? ` The class is on ${DAY.format(starts)}.` : weeks.length === 2 ? ` The classes are on ${DAY.format(starts)} and ${DAY.format(ends)}.` : ` The first class is on ${DAY.format(starts)}, and the last on ${DAY.format(ends)}.`);
  const steps = <div data-wide="" className={`grid min-w-0 gap-8 ${wide ? "" : READING}`}>{children}</div>;
  return (
    <SprintFrame {...page} page="planning" at={path} wide={wide} who={who ?? `${TRACK_SEES}${step === "start" ? "" : othersSee(team)}${step === "roles" ? " CTP staff can see in the audit log who changed a role." : step === "work" && page.shares ? ` ${OTHERS_SEE}` : ""}`}>
      <KeepSprint sprint={sprint} />
      <Sprints base={path} team={team} kept={teams.length > 1 ? { team: id } : {}} />
      <div className="grid gap-4">
        <div className="grid gap-1">
          <h2 className="font-heading text-xl font-semibold">{stage === "plan" && !coming ? `Plan Sprint ${sprint}` : `The plan of Sprint ${sprint}`}</h2>
          <p className="text-muted-foreground">{weeksInWords(weeks)}.{classes}</p>
        </div>
        <Tabs of={page} current={step} />
      </div>
      {coming ? (
        <>
          <p>You plan this sprint in class{coming.opens && ` on ${DAY.format(coming.opens)}`}.{!team.partner && " Until then, ideas go in the Backlog."}</p>
          {step === "roles" ? <AdvancementCard id="roles" title="Roles"><RolesInWords team={team} links /></AdvancementCard> : plan && <AdvancementCard id="before" title="Someone wrote this down before"><p>It stays, and it&apos;s in the boxes once you plan.</p><SprintRead part="plan" written={plan} /></AdvancementCard>}
          {backlog}
        </>
      ) : (
        <SprintDesk key={`${id} ${sprint}`} teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }} open={open} finished={stage === "finished"} reads={!open.plan}>{steps}</SprintDesk>
      )}
    </SprintFrame>
  );
}

const Star = ({ of: { northStar }, several, id }: { of: OwnSprint; several: boolean; id: string }) => (
  <p className="break-words">{northStar.text ? <><span className="text-muted-foreground">North Star:</span> {northStar.text}</> : <>Your team has no North Star yet. <Link href={several ? `/me/sprint?${new URLSearchParams({ team: id })}` : "/me/sprint"} className={LINK}>Write one first</Link>, so everyone knows what matters.</>}</p>
);
const TryNow = ({ text }: { text: string }) => <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {text}</p>;

/** What the plan said, once its last class was. */
const Locked = ({ team: { plan, stage } }: { team: OwnSprint }) => (
  <AdvancementCard id="plan" title="The plan">
    <p>{stage === "finished" ? "This sprint is finished, so its plan stays as it is." : "This sprint is over, so its plan stays as it is."}</p>
    <SprintRead part="plan" written={plan} />
  </AdvancementCard>
);

const GitHubLink = ({ href }: { href: string }) => <a href={href} target="_blank" rel="noreferrer" className={LINK}>See all issues on GitHub<span className="sr-only">, in a new tab</span></a>;

/** First: what the sprint is for, which issues are in it, with who, how big and by when, and the Backlog they come from. A team with the Planning board works that out on it, and the others tick issues in a list. */
export function WorkPage({ work, adds = false, ...props }: PlanPageProps & { work: Work; /** They can add an issue here. Otherwise GitHub has the form. */ adds?: boolean }) {
  const { sprint: team, teams, team: { id, repoLabels = [] } } = props;
  const { work: has, open, coming, plan, tryNow, taken, partner } = team;
  const next = stepOf(props, "roles");
  const onward = <Button asChild className="w-fit"><Link href={next.href}>Go on to {next.text}</Link></Button>;
  const board = work?.is === "board" ? work.page : null;
  /** They plan it on this page, and the Backlog is in the same list. */
  const plansHere = work !== null;
  const newIssue = has && (
    <Button asChild size="sm" variant="outline">
      {adds ? <Link href={`/me/sprint/planning/new?${new URLSearchParams({ sprint: String(team.sprint), ...(teams.length > 1 && { team: id }) })}`}>New issue</Link>
        : <a href={formUrl(has.url, { title: "", text: "", blockedBy: [], type: "type: feature", size: null, place: "backlog" }, repoLabels)} target="_blank" rel="noreferrer">New issue<span className="sr-only">, on GitHub in a new tab</span></a>}
    </Button>
  );
  const backlog = (
    <>
      <TakenCard taken={taken} own />
      {has && !plansHere && (
        <AdvancementCard id="backlog" title="Backlog" help={<HelpIcon about="the Backlog" />} action={newIssue}>
          {has.backlog.length === 0 ? <p className="text-muted-foreground">It&apos;s empty. Press New issue to add the first one. A feature, bug, chore or docs from GitHub without a week&apos;s milestone shows up here too.</p> : (
            <>
              <p>{has.backlog.length === 1 ? "1 issue" : `${has.backlog.length} issues`} for later, so nobody has to say when. What&apos;s left from an earlier sprint is on top.{open.plan && !coming && " To do one in this sprint, give it the milestone of one of its weeks on GitHub."}</p>
              <BacklogTable work={has} />
            </>
          )}
          <p className="text-sm text-muted-foreground">Change an issue on GitHub, and it changes here. <GitHubLink href={`${has.url}/issues`} /></p>
        </AdvancementCard>
      )}
    </>
  );
  const there = new Set<string | null>(work?.page.cards.map(({ url }) => url) ?? []);
  const others = plansHere && has ? has.backlog.filter(({ url }) => !there.has(url)) : [];
  return (
    <PlanFrame
      {...props}
      step="work"
      wide={board !== null}
      backlog={backlog}
      who={board ? (
        <>
          Everyone on {board.name} sees this board. CTP staff have no page with it. The goal is part of the plan, so the TAs, instructors and staff of your track can read that, and so can other teams. The AI gets the board and your ideas, without names, and CTP may be able to read that in the account of its AI.{" "}
          {props.shares && `${OTHERS_SEE} `}
          {board.shares.length > 0 && `You and the AI also get the titles of issues that ${new Intl.ListFormat("en").format(board.shares)} planned. `}
          <Link href="/docs/planning#who-sees-it" className={LINK}>Who sees what</Link>
        </>
      ) : undefined}
    >
      {open.plan ? <PlanStep written={plan} box="goal" above={<><Star of={team} several={teams.length > 1} id={team.id} />{tryNow && <TryNow text={tryNow} />}</>} /> : <Locked team={team} />}
      {!plansHere && has && (
        <AdvancementCard id="work" title="Work" help={<HelpIcon about="your milestone" />}>
          <Milestones work={has} />
        </AdvancementCard>
      )}
      {backlog}
      {board && <p className="max-w-3xl">Collect ideas together, turn them into cards, and say who does what by when.</p>}
      {work?.is === "board" ? <Board key={`${team.id} ${team.sprint}`} first={work.page} canPublish={work.canPublish} newIssue={newIssue} onward={open.plan && onward} />
        : work?.is === "pick" ? <WorkToPick key={`${team.id} ${team.sprint}`} pick={work.page} newIssue={newIssue} /> : null}
      {has && others.length > 0 && (
        <AdvancementCard id="also" title="Also in the Backlog">
          <p>You can&apos;t pick {others.length === 1 ? "this one" : "these"} here. Give {others.length === 1 ? "it" : "one"} the milestone of one of this sprint&apos;s weeks on GitHub, and it&apos;s in the sprint.</p>
          <BacklogTable work={{ ...has, backlog: others }} />
        </AdvancementCard>
      )}
      {has && plansHere && <p className="text-sm text-muted-foreground">Change an issue on GitHub, and it changes here. <GitHubLink href={`${has.url}/issues`} /></p>}
      {!has && !partner && <NoApp team={team} />}
      {open.plan && !board && onward}
    </PlanFrame>
  );
}

/** Every open issue of the repo, by team. */
export const AllTeamsPage = ({ shared, takes, ...page }: PlanPageProps & { shared: SharedPage; takes: boolean }) => (
  <SprintFrame {...page} page="planning" at="/me/sprint/planning/all-teams" who="The people on the teams that share this repo. They see which issues you have, too. The repo is public, so anyone can read that on GitHub.">
    <Tabs of={page} current="all" />
    <SharedBacklog key={shared.teamId} page={shared} takes={takes} />
  </SprintFrame>
);

/** Second: who has which role, who sits out, and who's away. */
export function RolesPage(props: PlanPageProps) {
  const { sprint: team } = props;
  const { id, sprint, roles, out, over, stage, people, partner, needs } = team;
  /** What each person has in this sprint, apart from one thing. */
  const has = (but: string) => {
    const all: Record<string, Has[]> = {};
    for (const { id: what, holder, name } of [...roles, ...out.flatMap((seat) => (seat.byItself ? [] : [{ ...seat, name: SITS }]))]) if (holder?.member && what !== but) (all[holder.member] ??= []).push({ id: what, name });
    return all;
  };
  const keeps = over || people.length < roles.length;
  const Said = ({ name, words, note }: { name: string; words: string; note?: string }) => (
    <div className="grid gap-1.5 py-3 sm:grid-cols-[8.5rem_minmax(0,18.75rem)_minmax(0,1fr)] sm:items-center sm:gap-x-5">
      <p className="font-medium">{name}</p>
      <p className="break-words">{words}</p>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
  const card = (
    <AdvancementCard id="roles" title="Roles" help={<HelpIcon about="picking roles" />}>
      {people.length >= roles.length ? (
        <p>Everyone has one role this sprint{out.length > 0 && ", or sits out"}. Nobody does the same one twice{out.length > 0 && ", and sitting out counts as one too"}. When nobody is left for one, it is open to everyone again.</p>
      ) : (
        <p>Your team has fewer people than roles, so some of you have two. Nobody does the same one twice until everyone had it.</p>
      )}
      <div className="grid divide-y divide-border">
        {roles.map(({ holder, not, ...role }) =>
          stage === "finished" || (over && holder) ? <Said key={role.id} name={role.name} words={holder?.name ?? "Nobody"} /> : <PickRole key={role.id} teamId={id} sprint={sprint} role={role} holder={holder} people={people} not={not} has={has(role.id)} keeps={keeps} />,
        )}
        {out.map(({ id: seat, holder, byItself, not }) =>
          over || byItself || stage === "finished" ? (
            <Said key={seat} name={SITS} words={holder?.name ?? "Nobody"} note={byItself ? "Everyone else has a role" : undefined} />
          ) : (
            <PickRole key={seat} teamId={id} sprint={sprint} role={{ id: seat, name: SITS }} holder={holder} people={people} not={not} has={has(seat)} keeps={keeps} sitsOut />
          ),
        )}
      </div>
      {needs && <p className="rounded-lg bg-muted px-3 py-2">{needs}</p>}
      <p className="text-sm text-muted-foreground">
        {stage !== "finished" && (over ? "A role that's filled in now is for the record, and earns no badge. " : "Anyone on the team can pick, and it saves right away. ")}{partner && "CTP staff can give a role badge for it. "}What helps with each:{" "}
        {roles.map(({ id: role, name }, at) => <span key={role}>{at > 0 && ", "}<Link href={`/me/sprint/roles/${role.toLowerCase()}`} className={LINK}>{name}</Link></span>)}
      </p>
    </AdvancementCard>
  );
  return (
    <PlanFrame {...props} step="roles">
      {team.open.plan ? <PlanStep written={team.plan} box="away" before={card} next={stepOf(props, "start")} back={stepOf(props, "work")} /> : card}
    </PlanFrame>
  );
}

const IS_IN: Record<Ready["id"], PlanStepId> = { goal: "work", work: "work", roles: "roles" };
const State = ({ done }: { done: boolean }) => {
  const Icon = done ? CircleCheck : Circle;
  return <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium"><Icon className={`size-5 ${done ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />{done ? "Done" : "Still open"}</span>;
};

/** Third: what's ready, what holds it back, and what to look at first. */
export function StartPage({ unsent = 0, ...props }: PlanPageProps & { /** Issues and cards with something that isn't on GitHub yet. This page goes by what's there. */ unsent?: number }) {
  const { sprint: team } = props;
  const { sprint, stage, needs, late, starts, canStart, work, waits, nudge } = team;
  const address = addressIn(props);
  const atClass = starts ? `at class on ${shortClassTime(starts)}` : "at its first class";
  const large = work ? largeIn(work) : [];
  const ready = stage === "plan" ? (
    <AdvancementCard id="ready" title="Ready to start?">
      <ul className="grid divide-y divide-border">
        {readyToStart(team).map(({ id, name, done, says, todo }) => (
          <li key={id} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
            <div className="grid min-w-0 gap-0.5">
              <p className="font-medium">{name}</p>
              <p className="break-words whitespace-pre-wrap text-muted-foreground">
                {says}
                {!done && <> <Link href={address(IS_IN[id])} className={LINK}>{todo}</Link></>}
              </p>
              {id === "work" && unsent > 0 && <p className="text-sm">{unsent === 1 ? "1 issue has" : `${unsent} issues have`} something in your plan that isn&apos;t on GitHub yet. This page goes by what&apos;s there now. <Link href={address("work")} className={LINK}>Publish it</Link></p>}
            </div>
            <State done={done} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <StartButton disabled={needs !== null || !canStart} />
        {needs && <p className="flex items-start gap-1.5"><Lock className="mt-1 size-4 shrink-0" aria-hidden="true" /><span>{needs}</span></p>}
      </div>
      <p className="text-sm text-muted-foreground">
        {late ? "It starts as soon as every role has someone." : needs ? `With every role filled, it starts by itself ${atClass}. With one still empty, it waits for you.` : canStart ? `Nobody has to press start: it starts by itself ${atClass}.` : `It starts by itself ${atClass}.`}
      </p>
    </AdvancementCard>
  ) : (
    <p>Sprint {sprint} is on. What you change here changes its plan.</p>
  );
  const first = (waits.clashes.length > 0 || waits.waits.length > 0 || large.length > 0 || nudge) && (
    <AdvancementCard id="first" title="Look at these first">
      <p className="text-muted-foreground">None of them stops you.</p>
      <PlanWarnings waits={waits} writes />
      {large.length > 0 && <SplitLarge features={large} />}
      {nudge && <PlanNudge nudge={nudge} />}
    </AdvancementCard>
  );
  return (
    <PlanFrame {...props} step="start">
      {team.open.plan ? <PlanStep written={team.plan} box="waitsOn" before={<>{ready}{first}</>} /> : <Locked team={team} />}
    </PlanFrame>
  );
}
