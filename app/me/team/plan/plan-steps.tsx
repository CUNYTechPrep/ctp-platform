import { Circle, CircleCheck, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageTabs } from "@/components/ctp/page-tabs";
import { PickRole, SITS, type Has } from "@/components/team-plan/pick-role";
import { GoalAndWork } from "@/components/team-plan/pick-work";
import { PlanNudge, PlanWarnings, SplitLarge } from "@/components/team-plan/plan-warnings";
import { KeepSprint, PlanStep, SprintDesk, SprintRead, StartButton } from "@/components/team-plan/sprint-writer";
import type { PickPage } from "@/lib/brainstorm/pick";
import { shortClassTime } from "@/lib/homework/weeks";
import { weeksInWords } from "@/lib/team-badges/board";
import { readyToStart, type Ready } from "@/lib/team-plan/ready";
import { largeIn } from "@/lib/team-plan/sprint";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { Backlog, Milestones, NoApp, RolesInWords } from "./sprint-of-team";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });

export type PlanStepId = "goal" | "roles" | "start";
const STEPS: { id: PlanStepId; text: string; path: string }[] = [
  { id: "goal", text: "Goal and work", path: "/me/team/plan" },
  { id: "roles", text: "Roles", path: "/me/team/plan/roles" },
  { id: "start", text: "Start", path: "/me/team/plan/start" },
];

export type PlanPageProps = { frame: DashboardFrameProps; team: OwnSprint; /** Every team they plan with, this one too. */ teams: { id: string; name: string }[] };

/** Where a page of the plan is. The team is only in it for someone who has more than one. */
const addressIn = ({ team, teams }: Pick<PlanPageProps, "team" | "teams">) => (step: PlanStepId, id = team.id) =>
  `${STEPS.find((one) => one.id === step)!.path}?${new URLSearchParams({ sprint: String(team.sprint), ...(teams.length > 1 && { team: id }) })}`;

/** The three pages of a sprint's plan have the same frame: what it's about, who runs it, and the other two. */
function PlanFrame({ frame, team, teams, step, children }: PlanPageProps & { step: PlanStepId; children: ReactNode }) {
  const { id, name, sprint, weeks, stage, starts, ends, tpm, plan, retro, open, coming } = team;
  const address = addressIn({ team, teams });
  const classes = starts && ends && (starts.getTime() === ends.getTime() ? ` The class is on ${DAY.format(starts)}.` : weeks.length === 2 ? ` The classes are on ${DAY.format(starts)} and ${DAY.format(ends)}.` : ` The first class is on ${DAY.format(starts)}, and the last on ${DAY.format(ends)}.`);
  return (
    <div>
      <PageTabs label="Plan of the sprint" pages={STEPS.map((one) => ({ url: address(one.id), title: one.text }))} current={address(step)} />
      <DashboardFrame
        {...frame}
        back={{ href: `/me/team?${new URLSearchParams({ sprint: String(sprint), team: id })}`, text: "Your team" }}
        title={stage === "plan" && !coming ? `Plan Sprint ${sprint}` : `The plan of Sprint ${sprint}`}
        description={`${teams.length > 1 ? `${name}. ` : ""}${weeksInWords(weeks)}.${classes || ""}`}
        who={`Your team, and the TAs, instructors and staff of your track.${step === "roles" ? " CTP staff can see in the audit log who changed a role." : ""}`}
      >
        <KeepSprint sprint={sprint} />
        {teams.length > 1 && <Choice label="Teams" of={teams.map((one) => ({ href: address(step, one.id), text: one.name, here: one.id === id }))} />}
        {coming ? (
          <>
            <p>You plan this sprint in class{coming.opens && ` on ${DAY.format(coming.opens)}`}.{!team.partner && " Until then, ideas go in the Backlog."}</p>
            {step === "roles" ? <AdvancementCard id="roles" title="Roles"><RolesInWords team={team} links /></AdvancementCard> : plan && <AdvancementCard id="before" title="Someone wrote this down before"><p>It stays, and it&apos;s in the boxes once you plan.</p><SprintRead part="plan" written={plan} /></AdvancementCard>}
          </>
        ) : (
          <SprintDesk key={`${id} ${sprint}`} teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }} open={open} finished={stage === "finished"}>
            <div data-wide="" className={`grid gap-8 ${READING}`}>{children}</div>
          </SprintDesk>
        )}
      </DashboardFrame>
    </div>
  );
}

const TryNow = ({ text }: { text: string }) => <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {text}</p>;

/** What the plan said, once its last class was. */
const Locked = ({ team: { plan, stage } }: { team: OwnSprint }) => (
  <AdvancementCard id="plan" title="The plan">
    <p>{stage === "finished" ? "This sprint is finished, so its plan stays as it is." : "This sprint is over, so its plan stays as it is."}</p>
    <SprintRead part="plan" written={plan} />
  </AdvancementCard>
);

/** First: what the sprint is for, and the work in it. */
export function GoalPage({ pick, ...props }: PlanPageProps & { /** What the work is picked with. Null where that's done on GitHub. */ pick: PickPage | null }) {
  const { team } = props;
  const address = addressIn(props);
  const work = team.work ? (
    <AdvancementCard id="work" title="Work" help={<HelpIcon about="your milestone" />}>
      <Milestones work={team.work} />
      <Backlog work={team.work} plans={team.open.plan} />
    </AdvancementCard>
  ) : <NoApp team={team} />;
  return (
    <PlanFrame {...props} step="goal">
      {team.open.plan && pick ? <GoalAndWork written={team.plan} above={team.tryNow && <TryNow text={team.tryNow} />} pick={pick} next={{ href: address("roles"), text: "Roles" }} /> : team.open.plan ? <PlanStep written={team.plan} box="goal" above={team.tryNow && <TryNow text={team.tryNow} />} after={work} next={{ href: address("roles"), text: "Roles" }} /> : <><Locked team={team} />{work}</>}
    </PlanFrame>
  );
}

/** Second: who has which role, who sits out, and who's away. */
export function RolesPage(props: PlanPageProps) {
  const { team } = props;
  const { id, sprint, roles, out, over, stage, people, partner, needs } = team;
  const address = addressIn(props);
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
      {team.open.plan ? <PlanStep written={team.plan} box="away" before={card} next={{ href: address("start"), text: "Start" }} back={{ href: address("goal"), text: "Goal and work" }} /> : card}
    </PlanFrame>
  );
}

const IS_IN: Record<Ready["id"], PlanStepId> = { goal: "goal", work: "goal", roles: "roles" };
const State = ({ done }: { done: boolean }) => {
  const Icon = done ? CircleCheck : Circle;
  return <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium"><Icon className={`size-5 ${done ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />{done ? "Done" : "Still open"}</span>;
};

/** Third: what's ready, what holds it back, and what to look at first. */
export function StartPage({ unsent = 0, ...props }: PlanPageProps & { /** Issues with something picked that isn't on GitHub yet. This page goes by what's there. */ unsent?: number }) {
  const { team } = props;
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
              {id === "work" && unsent > 0 && <p className="text-sm">{unsent === 1 ? "1 issue has" : `${unsent} issues have`} something you picked that isn&apos;t on GitHub yet. This page goes by what&apos;s there now. <Link href={address("goal")} className={LINK}>Put it on GitHub</Link></p>}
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
