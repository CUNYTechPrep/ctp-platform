import { Circle, CircleCheck, Flag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { LineStop, RouteLine } from "@/components/ctp/route-line";
import { OpensNext } from "@/components/standup/opens-next";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { TeamLabels } from "@/components/team-badges/team-labels";
import { Burndown, SizeKey } from "@/components/team-plan/burndown";
import { PickRole } from "@/components/team-plan/pick-role";
import { Row, Rows } from "@/components/team-plan/plan-parts";
import { PlanNudge, PlanWarnings, SplitLarge } from "@/components/team-plan/plan-warnings";
import { FinishSprint, ReopenSprint, SprintDesk, SprintPlan, SprintRead } from "@/components/team-plan/sprint-writer";
import { shortClassTime } from "@/lib/homework/weeks";
import { weeksInWords } from "@/lib/team-badges/board";
import { featuresOf, largeIn, type SprintFeature, type SprintWork } from "@/lib/team-plan/sprint";
import { SIZES, pointsIn } from "@/lib/team-plan/sizes";
import type { OwnSprint, SprintClosed, TeamSprintPage, WeekNotes } from "@/lib/team-plan/sprints";

import { Choice } from "../../teams/choice";
import { TeamNotes } from "../standup/team-notes";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
/** What someone on the team has that a reader doesn't. */
type Own = Pick<OwnSprint, "people" | "standup"> & { /** Of the team, in a repo that it shares. */ labels?: string[] };
const roleLink = (id: string) => `/me/team/roles/${id.toLowerCase()}`;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="font-heading text-lg font-semibold">{title}</h3>
    {children}
  </section>
);

/** The three stages of a sprint, and where it is now. */
function Stages({ team: { stage, starts, ends, open, coming, late }, finishes }: { team: TeamSprintPage; finishes: boolean }) {
  const at = ["plan", "progress", "finished"].indexOf(stage);
  const is = (stop: number) => (stop < at || stage === "finished" ? "done" : stop === at && !coming ? "here" : "ahead");
  const Says = ({ stop, ahead }: { stop: number; ahead: string }) => <p className="text-sm text-muted-foreground">{stop < at ? "Done" : stop === at && !coming ? (stage === "finished" ? "Locked" : "Now") : ahead}</p>;
  return (
    <RouteLine label="Stages of the sprint">
      <LineStop is={is(0)}>
        <p className="font-semibold">Plan</p>
        <Says stop={0} ahead={coming?.opens ? `In class on ${SHORT_DAY.format(coming.opens)}` : "Later"} />
      </LineStop>
      <LineStop is={is(1)}>
        <p className="font-semibold">In progress</p>
        <Says stop={1} ahead={late ? "Once every role has someone" : starts ? `By class on ${SHORT_DAY.format(starts)}` : "At its first class"} />
      </LineStop>
      <LineStop is={is(2)}>
        <p className="font-semibold">Finished</p>
        {finishes && open.retro ? <p className="text-sm"><a href="#finish" className={LINK}>Finish the sprint</a></p> : <Says stop={2} ahead={ends ? `After class on ${SHORT_DAY.format(ends)}` : "After its last class"} />}
      </LineStop>
    </RouteLine>
  );
}

const PickRoles = ({ team: { id, sprint, roles, over, later, partner, needs }, people }: { team: TeamSprintPage; people: Own["people"] }) => (
  <Part title="Roles">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {roles.map(({ holder, ...role }) =>
        over && holder ? (
          <div key={role.id} className="grid content-start gap-1.5">
            <p className="text-sm font-medium">{role.name}</p>
            <p className="break-words">{holder.name}</p>
          </div>
        ) : (
          <PickRole key={role.id} teamId={id} sprint={sprint} role={role} holder={holder} people={people} />
        ),
      )}
    </div>
    {needs && <p className="rounded-lg bg-muted px-3 py-2">{needs}</p>}
    <p className="text-sm text-muted-foreground">
      Anyone on the team can pick, and it saves right away. {partner ? "CTP staff can give a role badge for it." : "A role that's filled in after the last class earns no badge."} What helps with each:{" "}
      {roles.map(({ id: role, name }, at) => <span key={role}>{at > 0 && ", "}<Link href={roleLink(role)} className={LINK}>{name}</Link></span>)}
    </p>
    {later.length > 0 && (
      <p className="text-sm text-muted-foreground">
        You can pick roles for later too:{" "}
        {later.map(({ sprint: other }, at) => <span key={other}>{at > 0 && ", "}<Link href={`/me/team?sprint=${other}`} className={LINK}>Sprint {other}</Link></span>)}
      </p>
    )}
  </Part>
);

const FIRST = 5;
/** What the team may do later. The first few, so a long one doesn't push the sprint away. */
const Backlog = ({ work: { backlog }, plans }: { work: SprintWork; /** The reader is on the team, and a sprint is open to plan. */ plans: boolean }) =>
  backlog.length > 0 && (
    <Part title="Backlog">
      <p className="text-sm text-muted-foreground">For later, so nobody has to say when.{plans && " To do one in this sprint, give it the milestone of one of its weeks on GitHub."}</p>
      <Rows label="Backlog">{backlog.slice(0, FIRST).map((one) => <Row key={one.number} {...one} note={one.note ?? undefined} />)}</Rows>
      {backlog.length > FIRST && <More text={`Show the ${backlog.length - FIRST} others`}><Rows label="The rest of the Backlog">{backlog.slice(FIRST).map((one) => <Row key={one.number} {...one} note={one.note ?? undefined} />)}</Rows></More>}
    </Part>
  );

/** Who has each role, on one line where there's room. Only the team can open the pages that help with one. */
const RolesInWords = ({ roles, links }: { roles: TeamSprintPage["roles"]; links: boolean }) => (
  <dl aria-label="Roles" className="flex flex-wrap gap-x-6 gap-y-1">
    {roles.map(({ id, name, holder }) => (
      <div key={id} className="flex gap-1.5">
        <dt className="text-muted-foreground">{links ? <Link href={roleLink(id)} className={LINK}>{name}</Link> : name}</dt>
        <dd className="min-w-0 break-words">{holder ? `${holder.name}${holder.member ? "" : " (not on the team now)"}` : "Nobody yet"}</dd>
      </div>
    ))}
  </dl>
);

/** Without the app there's nothing from GitHub. A partner's repo never has it, so its team doesn't hear that something is missing. */
const NoApp = ({ team: { partner } }: { team: TeamSprintPage }) => (partner ? null : <p className="rounded-lg bg-muted p-4">Your milestones show up here once the team&apos;s repo has CTP&apos;s GitHub app. Ask CTP staff how to add it, and pick only this repo. Do it before you plan your first week. <AppLink href="/docs/your-team#your-milestone" className={LINK}>More about milestones</AppLink></p>);

/** For the plan: how much is in each week, and where to change it. */
function Milestones({ work: { url, weeks } }: { work: SprintWork }) {
  return (
    <Part title="Milestones">
      <Rows label="Milestones">
        {weeks.map(({ week, url: milestone, features }) => (
          <li key={week} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
            <span>Week {week}: {features.length === 0 ? "nothing planned yet" : `${some(features.length, "feature")}, ${some(pointsIn(features), "point")}`}</span>
            <AppLink href={milestone ?? `${url}/milestones`} className={LINK}>{milestone ? `Open Week ${week} on GitHub` : `Make Week ${week} on GitHub`}</AppLink>
          </li>
        ))}
      </Rows>
      <SizeKey />
    </Part>
  );
}

function State({ done, late }: { done: boolean; late: boolean }) {
  const Icon = done ? CircleCheck : late ? Flag : Circle;
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
      <Icon className={`size-5 ${done ? "text-primary" : late ? "text-destructive" : "text-muted-foreground"}`} aria-hidden="true" />
      {done ? "Done" : late ? "Late" : "Open"}
    </span>
  );
}

function Feature({ feature: { done, late, nobody, size, pulls, ...feature }, over }: { feature: SprintFeature; over: boolean }) {
  const notes = [
    <span key="size">{size ? SIZES[size].name : "No size, so it counts as medium"}</span>,
    ...pulls.map(({ number, url, waits }) => <span key={number}><AppLink href={url} className={LINK}>Pull request #{number}</AppLink>: {waits[0]!.toLowerCase()}{waits.slice(1)}</span>),
    ...(nobody && !done && !over ? [<span key="nobody">Nobody has it yet</span>] : []),
  ];
  return <Row {...feature} note={<span className="grid gap-0.5">{notes}</span>} end={<State done={done} late={late} />} />;
}

const FeaturesByWeek = ({ work: { url, weeks, unseen }, over = false }: { work: SprintWork; over?: boolean }) => (
  <>
    {weeks.map(({ week, due, url: milestone, features }) => (
      <Part key={week} title={`Week ${week}`}>
        <p className="-mt-2 text-sm text-muted-foreground">
          {due && `Due by class on ${shortClassTime(due)}. `}{features.length > 0 && `${features.filter(({ done }) => done).length} of ${some(features.length, "feature")} done. `}
          <AppLink href={milestone ?? `${url}/milestones`} className={LINK}>Open on GitHub<span className="sr-only">: Week {week}</span></AppLink>
        </p>
        {features.length === 0 ? <p className="text-muted-foreground">{over ? "Nothing was planned." : "Nothing is planned yet."}</p> : <Rows label={`Features of Week ${week}`}>{features.map((feature) => <Feature key={feature.number} feature={feature} over={over} />)}</Rows>}
      </Part>
    ))}
    {unseen && <p className="text-sm text-muted-foreground">GitHub has more in these milestones than the platform can see. Change something on each older issue, like a label, and it counts here.</p>}
  </>
);

function Work({ team: { id, work, waits, open, stage }, own }: { team: TeamSprintPage; own?: Own }) {
  if (!work) return null;
  const { also, burndown } = work;
  return (
    <AdvancementCard id={`work-${id}`} title="Milestones" help={own && <HelpIcon about="your milestone" />}>
      {burndown ? <Burndown data={burndown} /> : <p>{featuresOf(work).length > 0 ? "Every feature of this sprint was done before it started." : "No feature is planned for this sprint, so there's no chart yet."}</p>}
      <PlanWarnings waits={waits} writes={own !== undefined} />
      <FeaturesByWeek work={work} />
      {own?.labels && own.labels.length > 0 && <p className="text-sm text-muted-foreground">Something missing? Your team shares its repo, so a feature needs <TeamLabels labels={own.labels} /> too.</p>}
      {also.length > 0 && (
        <Part title="Not in this sprint's milestones">
          <Rows label="Not in this sprint's milestones">{also.map((one) => <Row key={one.number} {...one} />)}</Rows>
        </Part>
      )}
      {stage !== "finished" && <Backlog work={work} plans={own !== undefined && open.plan} />}
    </AdvancementCard>
  );
}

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

/** The team writes in the notes of one class at a time. Everyone else reads the newest, and the ones before it are folded. */
function Standups({ team: { id, stage, notes, ask, starts, sprint }, own }: { team: TeamSprintPage; own?: Own }) {
  const [newest, ...older] = notes;
  const week = own ? own.standup?.week : newest?.week;
  return (
    <AdvancementCard id={`standup-${id}`} title={week ? `Standup notes, Week ${week}` : "Standup notes"}>
      {ask && <p className="rounded-lg bg-muted p-4"><span className="font-medium">Ask at standup:</span> {ask}</p>}
      {own && notes.length > 1 && <Choice label="Weeks" of={notes.map((one) => ({ href: `/me/team?sprint=${sprint}&week=${one.week}`, text: `Week ${one.week}`, here: one.week === week }))} />}
      {stage !== "finished" && own?.standup?.opens && <OpensNext key={own.standup.opens.week} opens={own.standup.opens} shown={week ?? null} stay={`/me/team?week=${week}`} />}
      {!newest ? <p className="text-muted-foreground">{own ? "You can write them" : "The team can write them"} from an hour before class{starts && `, on ${shortClassTime(starts)}`}.</p> : own?.standup ? <TeamNotes key={own.standup.week} team={own.standup} week={own.standup.week!} /> : <Notes of={newest} />}
      {!own && older.map((one) => <More key={one.week} text={`Week ${one.week}`}><Notes of={one} /></More>)}
      {own && <p className="text-sm text-muted-foreground">The notes about you are on your advancement page too. <Link href="/docs/your-team#standup-notes" className={LINK}>About standup notes</Link></p>}
    </AdvancementCard>
  );
}

const Finished = ({ closed: { at, by, features } }: { closed: SprintClosed }) => (
  <p>
    {by ?? "Someone on the team"} finished it on {DAY.format(at)}{features ? (features.all === 0 ? ", with nothing planned on GitHub." : `, with ${features.done} of ${some(features.all, "feature")} done.`) : "."}
    {features && features.left.length > 0 && ` Left: ${new Intl.ListFormat("en").format(features.left.map((number) => `#${number}`))}.`}
  </p>
);

const TryNow = ({ text }: { text: string }) => <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {text}</p>;

/** One sprint of one team, and only the stage it's in. Without `own` someone only reads it. */
export function SprintOfTeam({ team, own, reopens = false }: { team: TeamSprintPage; own?: Own; /** They're staff of its track. */ reopens?: boolean }) {
  const { id, name, sprint, weeks, stage, tpm, roles, plan, retro, tryNow, work, closed, open, before, notes, canStart, starts, coming, needs, late } = team;
  const title = `Sprint ${sprint}, ${weeksInWords(weeks)}`;
  const planning = own && <PickRoles team={team} people={own.people} />;
  const warnings = <PlanWarnings waits={team.waits} writes={own !== undefined} />;
  const github = work ? <><Milestones work={work} />{stage === "plan" && largeIn(work).length > 0 && <SplitLarge features={largeIn(work)} />}{team.nudge && <PlanNudge nudge={team.nudge} />}{warnings}<Backlog work={work} plans={own !== undefined} /></> : <NoApp team={team} />;
  const parts = (
    <>
      {coming && (
        <AdvancementCard id={`plan-${id}`} title={title}>
          <p>{own ? "You plan" : "The team plans"} this sprint in class{coming.opens && ` on ${SHORT_DAY.format(coming.opens)}`}.{!team.partner && " Until then, ideas go in the Backlog."}</p>
          {plan && <><p>Someone wrote this down before.{own && " It stays, and it's in the boxes once you plan."}</p><SprintRead part="plan" written={plan} /></>}
          {planning ?? <Part title="Roles"><RolesInWords roles={roles} links={false} /></Part>}
          {work ? <Backlog work={work} plans={false} /> : <NoApp team={team} />}
        </AdvancementCard>
      )}
      {stage === "plan" && !coming && (
        <AdvancementCard id={`plan-${id}`} title={`Plan ${title}`}>
          {own && <p>{team.northStar.text ? "Look at your North Star at the top again. Is it still true?" : "You don't have a North Star yet. Write it at the top of this page, or start without one."}</p>}
          {tryNow && <TryNow text={tryNow} />}
          {own ? <SprintPlan written={plan} start={canStart}>{planning}{github}</SprintPlan> : <><SprintRead part="plan" written={plan} /><Part title="Roles"><RolesInWords roles={roles} links={false} /></Part>{github}</>}
          <p className="text-sm text-muted-foreground">{late ? "It starts as soon as every role has someone." : `${canStart && !needs ? "Nobody has to press start: it" : "It"} starts by itself ${starts ? `at class on ${shortClassTime(starts)}` : "at its first class"}${needs ? ", once every role has someone" : ""}.`}</p>
        </AdvancementCard>
      )}
      {stage === "progress" && (
        <>
          <AdvancementCard id={`goal-${id}`} title={title}>
            <p className="text-lg break-words whitespace-pre-wrap">{plan?.text.goal || <span className="text-muted-foreground">No goal is written down.</span>}</p>
            <RolesInWords roles={roles} links={own !== undefined} />
            {!work && <NoApp team={team} />}
            {own ? (
              <More text="Change the plan or the roles">
                {tryNow && <TryNow text={tryNow} />}
                {open.plan ? <SprintPlan written={plan} start={false}>{planning}</SprintPlan> : <> <SprintRead part="plan" written={plan} />{planning}</>}
              </More>
            ) : (plan || tryNow) && (
              <More text="The whole plan">{tryNow && <TryNow text={tryNow} />}<SprintRead part="plan" written={plan} /></More>
            )}
          </AdvancementCard>
          <Work team={team} own={own} />
        </>
      )}
      {stage === "finished" && closed && (
        <AdvancementCard id={`finished-${id}`} title={title}>
          <p className="text-lg break-words whitespace-pre-wrap">{plan?.text.goal || <span className="text-muted-foreground">No goal was written down.</span>}</p>
          <Finished closed={closed} />
          <RolesInWords roles={roles} links={own !== undefined} />
          <Part title="Retro"><SprintRead part="retro" written={retro} /></Part>
          {!own && notes.length > 0 && <More text="Standup notes">{notes.map((one) => <Part key={one.week} title={`Week ${one.week}`}><Notes of={one} /></Part>)}</More>}
          {work && <More text="Milestones"><FeaturesByWeek work={work} over /></More>}
          {work?.burndown && <More text="Burndown"><Burndown data={work.burndown} /></More>}
          {reopens && <ReopenSprint teamId={id} sprint={sprint} />}
        </AdvancementCard>
      )}
      {/* For the team it's this one place in every stage. In another one React would make new boxes, and what's typed would be gone once the sprint starts or someone finishes it. */}
      {(stage === "progress" || (own && notes.length > 0)) && <Standups key="standups" team={team} own={own} />}
      {!own && stage === "plan" && notes.length > 0 && <More text="Standup notes before the sprint"><Standups team={team} /></More>}
      {stage === "progress" && open.retro && (
        <section id="finish" className="scroll-mt-20">
          <AdvancementCard id={`finish-${id}`} title="Finish the sprint">
            {own ? <FinishSprint written={retro} before={before} /> : <><p>The team can finish it now.</p>{retro && <SprintRead part="retro" written={retro} />}</>}
          </AdvancementCard>
        </section>
      )}
    </>
  );
  return <section aria-label={name} data-sprint={sprint} className="grid gap-8"><Stages team={team} finishes={own !== undefined && stage === "progress"} />{own ? <SprintDesk teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }} open={open} finished={stage === "finished"}>{parts}</SprintDesk> : parts}</section>;
}
