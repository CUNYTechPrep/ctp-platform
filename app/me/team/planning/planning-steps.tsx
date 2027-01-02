import { Circle, CircleCheck, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageTabs } from "@/components/ctp/page-tabs";
import { PickRole, SITS, type Has } from "@/components/team-plan/pick-role";
import { WorkToPick } from "@/components/team-plan/pick-work";
import { PlanNudge, PlanWarnings, SplitLarge } from "@/components/team-plan/plan-warnings";
import { KeepSprint, PlanStep, SprintDesk, SprintRead, StartButton } from "@/components/team-plan/sprint-writer";
import { Button } from "@/components/ui/button";
import { shortClassTime } from "@/lib/homework/weeks";
import { weeksInWords } from "@/lib/team-badges/board";
import { readyToStart, type Ready } from "@/lib/team-plan/ready";
import { largeIn } from "@/lib/team-plan/sprint";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import type { DashboardFrameProps } from "../../dashboard-frame";
import { Sprints } from "../plan/plan-view";
import { Backlog, Milestones, NoApp, RolesInWords } from "../plan/sprint-of-team";
import { TeamFrame, TRACK_SEES, type TeamPageProps } from "../team-view";
import { Board } from "./board";
import type { Work } from "./load-work";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });

export type PlanStepId = "goal" | "work" | "roles" | "start";
const STEPS: { id: PlanStepId; text: string; path: string }[] = [
  { id: "goal", text: "Goal", path: "/me/team/planning" },
  { id: "work", text: "Work", path: "/me/team/planning/work" },
  { id: "roles", text: "Roles", path: "/me/team/planning/roles" },
  { id: "start", text: "Start", path: "/me/team/planning/start" },
];
/** A partner's repo has nothing here, so that team has no work to pick. */
const stepsOf = ({ partner }: OwnSprint) => STEPS.filter(({ id }) => id !== "work" || !partner);

export type PlanPageProps = TeamPageProps & { /** The one that's planned. */ sprint: OwnSprint };

/** Where a step is. The team is only in it for someone who has more than one. */
const addressIn = ({ sprint: { sprint }, team, teams }: Pick<PlanPageProps, "sprint" | "team" | "teams">) => (step: PlanStepId) =>
  `${STEPS.find((one) => one.id === step)!.path}?${new URLSearchParams({ sprint: String(sprint), ...(teams.length > 1 && { team: team.id }) })}`;
/** The step before or after this one. */
const besideOf = (props: PlanPageProps, step: PlanStepId, by: 1 | -1) => {
  const steps = stepsOf(props.sprint);
  const { id, text } = steps[steps.findIndex((one) => one.id === step) + by]!;
  return { href: addressIn(props)(id), text };
};

/** The steps of planning a sprint have the same frame: which sprint, its classes, and the other steps. */
function PlanFrame({ step, who, wide, children, ...page }: PlanPageProps & Pick<DashboardFrameProps, "wide"> & { step: PlanStepId; /** When it isn't who sees the rest of the plan. */ who?: ReactNode; children: ReactNode }) {
  const { sprint: team, teams } = page;
  const { id, sprint, weeks, stage, starts, ends, tpm, plan, retro, open, coming } = team;
  const address = addressIn(page);
  const { path } = STEPS.find((one) => one.id === step)!;
  const classes = starts && ends && (starts.getTime() === ends.getTime() ? ` The class is on ${DAY.format(starts)}.` : weeks.length === 2 ? ` The classes are on ${DAY.format(starts)} and ${DAY.format(ends)}.` : ` The first class is on ${DAY.format(starts)}, and the last on ${DAY.format(ends)}.`);
  const steps = <div data-wide="" className={`grid min-w-0 gap-8 ${wide ? "" : READING}`}>{children}</div>;
  return (
    <TeamFrame {...page} page="planning" at={path} wide={wide} who={who ?? `${TRACK_SEES}${step === "roles" ? " CTP staff can see in the audit log who changed a role." : ""}`}>
      <KeepSprint sprint={sprint} />
      <Sprints base={path} team={team} kept={teams.length > 1 ? { team: id } : {}} />
      <div className="grid gap-4">
        <div className="grid gap-1">
          <h2 className="font-heading text-xl font-semibold">{stage === "plan" && !coming ? `Plan Sprint ${sprint}` : `The plan of Sprint ${sprint}`}</h2>
          <p className="text-muted-foreground">{weeksInWords(weeks)}.{classes}</p>
        </div>
        <PageTabs label="Plan of the sprint" pages={stepsOf(team).map((one) => ({ url: address(one.id), title: one.text }))} current={address(step)} />
      </div>
      {coming ? (
        <>
          <p>You plan this sprint in class{coming.opens && ` on ${DAY.format(coming.opens)}`}.{!team.partner && " Until then, ideas go in the Backlog."}</p>
          {step === "roles" ? <AdvancementCard id="roles" title="Roles"><RolesInWords team={team} links /></AdvancementCard> : plan && <AdvancementCard id="before" title="Someone wrote this down before"><p>It stays, and it&apos;s in the boxes once you plan.</p><SprintRead part="plan" written={plan} /></AdvancementCard>}
        </>
      ) : step === "work" ? steps : (
        <SprintDesk key={`${id} ${sprint}`} teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }} open={open} finished={stage === "finished"}>{steps}</SprintDesk>
      )}
    </TeamFrame>
  );
}

const Star = ({ of: { northStar }, several, id }: { of: OwnSprint; several: boolean; id: string }) => (
  <p className="break-words">{northStar.text ? <><span className="text-muted-foreground">North Star:</span> {northStar.text}</> : <>Your team has no North Star yet. <Link href={several ? `/me/team?${new URLSearchParams({ team: id })}` : "/me/team"} className={LINK}>Write one first</Link>, so everyone knows what matters.</>}</p>
);
const TryNow = ({ text }: { text: string }) => <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {text}</p>;

/** What the plan said, once its last class was. */
const Locked = ({ team: { plan, stage } }: { team: OwnSprint }) => (
  <AdvancementCard id="plan" title="The plan">
    <p>{stage === "finished" ? "This sprint is finished, so its plan stays as it is." : "This sprint is over, so its plan stays as it is."}</p>
    <SprintRead part="plan" written={plan} />
  </AdvancementCard>
);

/** First: what the sprint is for. */
export function GoalPage(props: PlanPageProps) {
  const { sprint: team, teams } = props;
  const above = <><Star of={team} several={teams.length > 1} id={team.id} />{team.tryNow && <TryNow text={team.tryNow} />}</>;
  return <PlanFrame {...props} step="goal">{team.open.plan ? <PlanStep written={team.plan} box="goal" above={above} next={besideOf(props, "goal", 1)} /> : <Locked team={team} />}</PlanFrame>;
}

/** Second: which issues are in the sprint, with who, how big and by when. A team with the Planning board works that out on it, and the others tick issues in a list. */
export function WorkPage({ work, ...props }: PlanPageProps & { work: Work }) {
  const { sprint: team, teams } = props;
  const [next, back] = [besideOf(props, "work", 1), besideOf(props, "work", -1)];
  const board = work?.is === "board" ? work.page : null;
  return (
    <PlanFrame
      {...props}
      step="work"
      wide={board !== null}
      who={board ? (
        <>
          Everyone on {board.name} sees this board. CTP staff have no page with it. The AI gets the board and your ideas, without names, and CTP may be able to read that in the account of its AI.{" "}
          {board.shares.length > 0 && `You and the AI also get the titles of issues that ${new Intl.ListFormat("en").format(board.shares)} planned. `}
          <Link href="/docs/planning#who-sees-it" className={LINK}>Who sees what</Link>
        </>
      ) : undefined}
    >
      {team.open.plan && (
        <div className="grid max-w-3xl gap-1">
          <Star of={team} several={teams.length > 1} id={team.id} />
          <p className="break-words whitespace-pre-wrap"><span className="text-muted-foreground">Goal:</span> {team.plan?.text.goal || "Not filled in"}</p>
        </div>
      )}
      {work?.is === "board" && <p className="max-w-3xl">Collect ideas together, turn them into cards, and say who does what by when.</p>}
      {work?.is === "board" ? <Board key={`${team.id} ${team.sprint}`} first={work.page} canPublish={work.canPublish} />
        : work?.is === "pick" ? <WorkToPick key={`${team.id} ${team.sprint}`} pick={work.page} />
        : team.work ? (
          <AdvancementCard id="work" title="Work" help={<HelpIcon about="your milestone" />}>
            <Milestones work={team.work} />
            <Backlog work={team.work} plans={team.open.plan} />
          </AdvancementCard>
        ) : <NoApp team={team} />}
      {team.open.plan && (
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="default"><Link href={next.href}>Go on to {next.text}</Link></Button>
          <Button asChild variant="ghost"><Link href={back.href}>Back to {back.text}</Link></Button>
        </div>
      )}
    </PlanFrame>
  );
}

/** Third: who has which role, who sits out, and who's away. */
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
        {roles.map(({ id: role, name }, at) => <span key={role}>{at > 0 && ", "}<Link href={`/me/team/roles/${role.toLowerCase()}`} className={LINK}>{name}</Link></span>)}
      </p>
    </AdvancementCard>
  );
  return (
    <PlanFrame {...props} step="roles">
      {team.open.plan ? <PlanStep written={team.plan} box="away" before={card} next={besideOf(props, "roles", 1)} back={besideOf(props, "roles", -1)} /> : card}
    </PlanFrame>
  );
}

const IS_IN: Record<Ready["id"], PlanStepId> = { goal: "goal", work: "work", roles: "roles" };
const State = ({ done }: { done: boolean }) => {
  const Icon = done ? CircleCheck : Circle;
  return <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium"><Icon className={`size-5 ${done ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />{done ? "Done" : "Still open"}</span>;
};

/** Fourth: what's ready, what holds it back, and what to look at first. */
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
