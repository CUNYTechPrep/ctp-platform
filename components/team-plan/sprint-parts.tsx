import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { weeksInWords } from "@/lib/team-badges/board";
import type { SprintWork } from "@/lib/team-plan/sprint";
import type { SprintClosed, TeamSprintPage } from "@/lib/team-plan/sprints";

import { Features, Rows, Row } from "./plan-parts";
import { CloseSprint, ReopenSprint, SprintDesk, SprintRead, SprintText } from "./sprint-writer";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="font-heading text-lg font-semibold">{title}</h3>
    {children}
  </section>
);

function OnGitHub({ work: { url, features, carried, noWeek, unseen }, weeks, over }: { work: SprintWork; weeks: number[]; over: boolean }) {
  const nobody = over ? [] : features.filter((one) => one.nobody && !one.done);
  return (
    <>
      <Part title={`Planned for ${weeksInWords(weeks)}`}>
        {features.length === 0 ? <p className="text-muted-foreground">{over ? "Nothing was planned." : "Nothing is planned yet."}</p> : (
          <>
            <p>{features.filter(({ done }) => done).length} of {some(features.length, "feature")} done.</p>
            {weeks.map((week) => { const its = features.filter((one) => one.week === week); return its.length > 0 && <div key={week} className="grid gap-2"><h4 className="font-medium">Week {week}</h4><Features label={`Planned for Week ${week}`} of={its} /></div>; })}
          </>
        )}
        {unseen && <p className="text-sm text-muted-foreground">GitHub has more in these milestones than the platform can see. Change something on each older issue, like a label, and it counts here.</p>}
      </Part>
      {nobody.length > 0 && (
        <Part title="Nobody has these yet">
          <Rows label="Nobody has these yet">{nobody.map((one) => <Row key={one.number} {...one} note={`Week ${one.week}`} />)}</Rows>
        </Part>
      )}
      {carried.length > 0 && (
        <Part title="Still open from before">
          <p>Give each one a week of this sprint or a later one, or close it.</p>
          <Rows label="Still open from before">{carried.map((one) => <Row key={one.number} {...one} note={`Was due in Week ${one.week}`} />)}</Rows>
        </Part>
      )}
      {noWeek.length > 0 && (
        <Part title="Needs a due week">
          <Rows label="Features without a week">{noWeek.map((one) => <Row key={one.number} {...one} />)}</Rows>
        </Part>
      )}
      {!over && <p className="text-sm text-muted-foreground">Features stay on GitHub, so plan them there. <AppLink href={`${url}/milestones`} className={LINK}>Open the milestones</AppLink></p>}
    </>
  );
}

const Closed = ({ closed: { at, by, features } }: { closed: SprintClosed }) => (
  <p>
    {by ?? "Someone on the team"} closed it on {DAY.format(at)}{features ? features.all === 0 ? ", with nothing planned on GitHub." : `, with ${features.done} of ${some(features.all, "feature")} done.` : "."}
    {features && features.left.length > 0 && ` Left: ${new Intl.ListFormat("en").format(features.left.map((number) => `#${number}`))}.`}
  </p>
);

/** Planning, looking back and closing, for one sprint of one team. `reopen` is for whoever only reads it. */
export function SprintOfTeam({ team, reads }: { team: TeamSprintPage; /** Someone who isn't on the team, and whether they can open a closed one again. */ reads?: { reopens: boolean } }) {
  const { id, name, sprint, weeks, is, tpm, roles, plan, retro, tryNow, work, closed, open, before } = team;
  const who = reads ? "The team, and the TAs, instructors and staff of its track" : "Your team, and the TAs, instructors and staff of your track";
  const missing = roles.filter(({ holder }) => holder === null);
  const parts = (
    <>
      <AdvancementCard id={`plan-${id}`} title={`Plan of Sprint ${sprint}, ${weeksInWords(weeks)}`} who={who}>
        {tryNow && <p className="rounded-lg bg-muted p-4 break-words whitespace-pre-wrap"><span className="font-medium">From the last retro, one thing to try:</span> {tryNow}</p>}
        {reads ? <SprintRead part="plan" written={plan} /> : <SprintText part="plan" written={plan} open={open.plan} />}
        <Part title="Roles">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {roles.map((role) => <div key={role.id}><dt className="text-sm text-muted-foreground">{role.name}</dt><dd className="break-words">{role.holder ?? "Nobody yet"}</dd></div>)}
          </dl>
          {!reads && missing.length > 0 && <Link href="/me/team/roles" className={`${LINK} w-fit`}>Pick who has each role</Link>}
        </Part>
        {work ? <OnGitHub work={work} weeks={weeks} over={is === "over" || closed !== null} /> : <p className="rounded-lg bg-muted p-4">The features aren&apos;t here, because the team doesn&apos;t have a repo with CTP&apos;s GitHub app.</p>}
      </AdvancementCard>
      <AdvancementCard id={`retro-${id}`} title={`Retro of Sprint ${sprint}`} who={who}>
        {!reads && open.retro && <p>Write down what the team agrees on. It&apos;s about how you work together, so leave names out.</p>}
        {!open.retro && !closed && !retro ? <p className="text-muted-foreground">It opens an hour before the sprint&apos;s last class.</p> : reads ? <SprintRead part="retro" written={retro} /> : <SprintText part="retro" written={retro} open={open.retro} />}
      </AdvancementCard>
      <AdvancementCard id={`close-${id}`} title={closed ? `Sprint ${sprint} is closed` : `Closing Sprint ${sprint}`}>
        {closed ? <Closed closed={closed} /> : !open.retro ? <p className="text-muted-foreground">The team can close it from an hour before its last class.</p> : (
          <>
            {before.length > 0 ? <><p>Look at these first. None of them stops you.</p><ul className="list-disc pl-5">{before.map((one) => <li key={one}>{one}</li>)}</ul></> : <p>Everything is done and written down.</p>}
            {!reads && <CloseSprint before={before} />}
          </>
        )}
        {closed && reads?.reopens && <ReopenSprint teamId={id} sprint={sprint} />}
        <p className="text-sm text-muted-foreground">Closing changes nothing about homework, levels or badges. A sprint that nobody closes ends all the same.</p>
      </AdvancementCard>
    </>
  );
  return <section aria-label={name} className="grid gap-8">{reads ? parts : <SprintDesk teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }}>{parts}</SprintDesk>}</section>;
}
