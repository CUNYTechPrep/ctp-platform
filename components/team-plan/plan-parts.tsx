import { Circle, CircleCheck, Flag, GitMerge } from "lucide-react";
import type { ReactNode } from "react";

import { More } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { Badge } from "@/components/ui/badge";
import { formatClassTime } from "@/lib/homework/weeks";
import type { Plan, PlanFeature, PlanMilestone, WeekWork } from "@/lib/team-plan/plan";

import { Burndown } from "./burndown";

const LINK = "text-link underline underline-offset-4";
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** One line of a list, with a link to GitHub. */
export function Row({ url, number, title, note, end }: { url: string; number?: number; title: string; note?: ReactNode; end?: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <AppLink href={url} className={`${LINK} w-fit max-w-full wrap-anywhere`}>
          {title}
          {number !== undefined && <span className="text-muted-foreground"> #{number}</span>}
        </AppLink>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </span>
      {end}
    </li>
  );
}

export const Rows = ({ label, children }: { label: string; children: ReactNode }) => (
  <ul aria-label={label} className="grid divide-y divide-border">
    {children}
  </ul>
);

const State = ({ done }: { done: boolean }) => (
  <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
    {done ? <CircleCheck className="size-5 text-primary" aria-hidden="true" /> : <Circle className="size-5 text-muted-foreground" aria-hidden="true" />}
    {done ? "Done" : "Open"}
  </span>
);

export const Features = ({ label, of }: { label: string; of: PlanFeature[] }) => (
  <Rows label={label}>
    {of.map((feature) => (
      <Row key={feature.number} {...feature} end={<State done={feature.done} />} />
    ))}
  </Rows>
);

/** One sentence about the plan, and one question for standup. The same as in Slack, unless AI wrote that one. */
export const AskAtStandup = ({ words }: { words: Plan["words"] }) =>
  words && (
    <div className="grid gap-1 rounded-lg border border-border bg-muted p-4">
      <p>{words.summary}</p>
      <p className="font-medium">Ask at standup: {words.question}</p>
    </div>
  );

/** How the plan stands, what to ask at standup, and what every open pull request waits on. */
export function PlanNow({ plan: { total, done, late, left, classesLeft, pulls, burndown, words } }: { plan: Plan }) {
  return (
    <>
      <AskAtStandup words={words} />
      {total > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[["Done", `${done} of ${total}`], ["Late", String(late.length)], ["Features left", String(left)], ["Classes left", String(classesLeft)]].map(([name, value]) => (
              <div key={name}>
                <dt className="text-sm text-muted-foreground">{name}</dt>
                <dd className="font-heading text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <Burndown weeks={burndown} />
        </>
      )}
      <section className="grid gap-3">
        <h3 className="font-heading text-lg font-semibold">Open pull requests</h3>
        {pulls.length === 0 ? (
          <p className="text-muted-foreground">None are open.</p>
        ) : (
          <Rows label="Open pull requests">
            {pulls.map(({ waits, ...pull }) => (
              <Row key={pull.number} {...pull} note={`${waits[0]!.toUpperCase()}${waits.slice(1)}`} />
            ))}
          </Rows>
        )}
      </section>
    </>
  );
}

function Milestone({ milestone: { week, due, url, features, unseen, is } }: { milestone: PlanMilestone }) {
  const done = features.filter((feature) => feature.done).length;
  const late = is === "over" && done < features.length;
  return (
    <section aria-label={`Week ${week}`} className="grid gap-3 py-5 first:pt-0 last:pb-0">
      <div>
        <h3 className="flex flex-wrap items-center gap-2 font-heading text-lg font-semibold">
          Week {week}
          {is === "now" && <Badge>Next class</Badge>}
          {late && (
            <Badge variant="outline" className="gap-1">
              <Flag className="size-3.5" aria-hidden="true" /> Late
            </Badge>
          )}
        </h3>
        <p className="text-sm text-muted-foreground">
          {is === "over" ? "Was due" : "Due"} by class on {formatClassTime(due)}.{features.length > 0 && ` ${done} of ${some(features.length, "feature")} done.`}
        </p>
      </div>
      {features.length > 0 ? <Features label={`Week ${week} features`} of={features} /> : <p>Nothing is planned for it yet.</p>}
      {unseen && <p className="text-sm text-muted-foreground">GitHub has more in this milestone than the platform can see. Change something on each older issue, like a label, and it counts here.</p>}
      {url && (
        <AppLink href={url} className={`${LINK} w-fit`}>
          Open Week {week} on GitHub
        </AppLink>
      )}
    </section>
  );
}

/** The whole plan by milestone. What needs something comes first, and finished weeks are folded. */
export function Milestones({ plan: { milestones, noWeek, url } }: { plan: Plan }) {
  const isOver = ({ is, features, unseen }: PlanMilestone) => is === "over" && !unseen && features.every(({ done }) => done);
  const before = milestones.filter(isOver);
  return (
    <>
      {noWeek.length > 0 && (
        <section aria-label="Needs a due week" className="grid gap-3 rounded-lg border border-border p-4">
          <h3 className="font-heading text-lg font-semibold">Needs a due week</h3>
          <p>Give each one a week&apos;s milestone on GitHub.</p>
          <Features label="Features without a week" of={noWeek} />
        </section>
      )}
      <div className="divide-y divide-border">
        {milestones.filter((one) => !isOver(one)).map((one) => (
          <Milestone key={one.week} milestone={one} />
        ))}
      </div>
      {before.length > 0 && (
        <More text={`${some(before.length, "finished week")}`}>
          <div className="divide-y divide-border">
            {before.map((one) => (
              <Milestone key={one.week} milestone={one} />
            ))}
          </div>
        </More>
      )}
      <p className="text-sm text-muted-foreground">
        The plan is on GitHub, so change it there: a planned feature is an issue with the label <code>type: feature</code> and a week&apos;s milestone.{" "}
        <AppLink href={`${url}/milestones`} className={LINK}>
          Open the milestones
        </AppLink>
      </p>
    </>
  );
}

/** What happened in one week: its plan, what got finished and what merged. */
export function WeekOfWork({ work: { week, due, planned, finished, merged } }: { work: WeekWork }) {
  const others = finished.filter(({ number }) => !planned.some((one) => one.number === number));
  return (
    <>
      <p className="text-muted-foreground">Up to class on {formatClassTime(due)}.</p>
      <section className="grid gap-3">
        <h3 className="font-heading text-lg font-semibold">Planned for Week {week}</h3>
        {planned.length > 0 ? <Features label={`Planned for Week ${week}`} of={planned} /> : <p className="text-muted-foreground">Nothing was planned for it.</p>}
      </section>
      {others.length > 0 && (
        <section className="grid gap-3">
          <h3 className="font-heading text-lg font-semibold">Also finished in this week</h3>
          <Features label="Also finished in this week" of={others} />
        </section>
      )}
      <section className="grid gap-3">
        <h3 className="font-heading text-lg font-semibold">Merged in this week</h3>
        {merged.length === 0 ? (
          <p className="text-muted-foreground">No pull request merged.</p>
        ) : (
          <Rows label="Merged in this week">
            {merged.map((pull) => (
              <Row key={pull.number} {...pull} end={<GitMerge className="size-5 shrink-0 text-primary" aria-hidden="true" />} />
            ))}
          </Rows>
        )}
      </section>
    </>
  );
}
