import { Circle, CircleCheck, Flag, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { TeamLabels } from "@/components/team-badges/team-labels";
import { Badge } from "@/components/ui/badge";
import type { PlanClash } from "@/lib/team-plan/clashes";
import { issuesOf, needsSomeone, type IssueIs, type SprintIssue } from "@/lib/team-plan/issues";
import { calledOf } from "@/lib/team-plan/ready";
import { SIZES } from "@/lib/team-plan/sizes";
import type { SprintWork } from "@/lib/team-plan/sprint";
import type { TeamSprintPage } from "@/lib/team-plan/sprints";
import { cn } from "@/lib/utils";

import { Outside } from "./lines";
import { PlanWarnings } from "./plan-warnings";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const LIST = new Intl.ListFormat("en");
const lower = (words: string) => `${words[0]!.toLowerCase()}${words.slice(1)}`;
/** Issue, who, size, due and status, in one row where there's room. */
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_9.5rem_5.5rem_7.5rem_6.5rem] md:gap-x-4";

const STATUS: Record<IssueIs, { icon: typeof Circle; word: string; color: string }> = {
  late: { icon: Flag, word: "Late", color: "text-destructive" },
  blocked: { icon: TriangleAlert, word: "Blocked", color: "text-chart-2" },
  open: { icon: Circle, word: "Open", color: "text-muted-foreground" },
  done: { icon: CircleCheck, word: "Done", color: "text-primary" },
};
function Status({ is }: { is: IssueIs }) {
  const { icon: Icon, word, color } = STATUS[is];
  return <span className="flex items-center gap-1.5 text-sm font-medium"><Icon aria-hidden="true" className={cn("size-5 shrink-0", color)} />{word}</span>;
}

const when = ({ is, due }: PlanClash) => ({ late: `, which was due ${due ? DAY.format(due) : "before"}`, "same day": ", due the same day", after: `, due after it${due ? ` on ${DAY.format(due)}` : ""}`, "no week": ", which nobody planned yet" })[is];
const WaysOut = () => <Link href="/docs/your-team#two-features-in-each-others-way" className={LINK}>Three ways out</Link>;

/** What's in the way of one issue, a line each. */
export function notesOf({ is, live, pulls, waitsFor, holdsUp }: SprintIssue, forTeam: boolean): ReactNode[] {
  return [
    ...(live && forTeam && is === "late" ? [<span key="live">Your instructor didn&apos;t finish it in class. Put it back in the Backlog on Planning, or give it another class there.</span>] : []),
    ...pulls.map(({ number, url, waits }) => <span key={`pull ${number}`}><AppLink href={url} className={LINK}>Pull request #{number}</AppLink>: {lower(waits)}{forTeam && is === "late" && /no review yet/i.test(waits) && ". Who can look today?"}</span>),
    ...waitsFor.map((clash) => <span key={clash.line.id}>Waits for <Outside href={clash.by.url}>{clash.by.title}</Outside>{clash.by.team && ` of ${clash.by.team}`}{when(clash)}.{forTeam && <> {clash.by.team && "Talk to them. "}<WaysOut /></>}</span>),
    ...holdsUp.map((clash) => <span key={clash.line.id}>{clash.blocked.team} waits for it, for <Outside href={clash.blocked.url}>{clash.blocked.title}</Outside>.{forTeam && <> <WaysOut /></>}</span>),
  ];
}

const who = ({ who: people, nobody }: SprintIssue) => (people.length > 0 ? LIST.format(people.map(({ name }) => name)) : nobody ? "Nobody yet" : "Someone else");

/** Every issue of a sprint in one table. On a phone each is a block, with the same parts in it. */
export function IssuesTable({ issues, label, notes, columns = COLUMNS, isDue = true, hasSizes = true }: { issues: readonly SprintIssue[]; label: string; notes: (issue: SprintIssue) => ReactNode[]; columns?: string; /** When it's due and how it stands. */ isDue?: boolean; /** How big each one is. */ hasSizes?: boolean }) {
  const head = (text: string) => <span role="columnheader">{text}</span>;
  return (
    <div role="table" aria-label={label}>
      <div role="rowgroup" className="max-md:sr-only">
        <div role="row" className={cn("grid pb-2 text-sm font-medium text-muted-foreground", columns)}>{head("Issue")}{head("Who")}{hasSizes && head("Size")}{isDue && <>{head("Due")}{head("Status")}</>}</div>
      </div>
      <div role="rowgroup" className="divide-y divide-border border-t border-border">
        {issues.map((issue) => {
          const lines = notes(issue);
          return (
            <div role="row" key={issue.number} className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-2.5 md:items-center", columns)}>
              {/* On a phone who has it goes between the title and what's in the way. */}
              <div role="rowheader" className="contents md:grid md:gap-0.5">
                <span className="order-1 min-w-0 wrap-anywhere"><AppLink href={issue.url} className={LINK}>{issue.title}</AppLink> <span className="text-muted-foreground">#{issue.number}{issue.kind && `, ${issue.kind}`}</span></span>
                {lines.length > 0 && <span className="order-4 col-span-2 grid gap-0.5 text-sm text-muted-foreground wrap-anywhere md:col-span-1">{lines}</span>}
              </div>
              <div className="order-3 col-span-2 flex flex-wrap gap-x-1.5 text-sm text-muted-foreground md:contents md:text-base">
                <span role="cell" className="min-w-0 wrap-anywhere md:text-foreground">{who(issue)}</span>
                {hasSizes && <span role="cell" className="max-md:before:content-['·_'] md:text-foreground">{issue.size ? SIZES[issue.size].name : "No size"}</span>}
                {isDue && <span role="cell" className="max-md:before:content-['·_'] md:text-foreground">{issue.due ? DAY.format(issue.due) : `Week ${issue.week}`}</span>}
              </div>
              {isDue && <span role="cell" className="order-2 md:order-none"><Status is={issue.is} /></span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The Backlog, what's left from an earlier sprint first. */
export function BacklogTable({ work: { backlog } }: { work: SprintWork }) {
  const columns = "grid-cols-[minmax(0,1fr)_5.5rem] gap-x-4 sm:grid-cols-[minmax(0,1fr)_8rem]";
  return (
    <div role="table" aria-label="Backlog">
      <div role="rowgroup"><div role="row" className={cn("grid pb-2 text-sm font-medium text-muted-foreground", columns)}><span role="columnheader">Issue</span><span role="columnheader">Size</span></div></div>
      <div role="rowgroup" className="divide-y divide-border border-t border-border">
        {backlog.map(({ number, title, url, size, note, kind }) => (
          <div role="row" key={number} className={cn("grid items-center py-2.5", columns)}>
            <span role="rowheader" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere"><span className="min-w-0"><AppLink href={url} className={LINK}>{title}</AppLink> <span className="text-muted-foreground">#{number}{kind && `, ${kind}`}</span></span>{note && <Badge variant="secondary">{note}</Badge>}</span>
            <span role="cell">{size ? SIZES[size].name : "No size"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The work of a sprint: how much is done, what needs someone, and every issue with who has it. */
export function IssuesCard({ team: { id, work, waits, stage }, people, labels, pick }: { team: TeamSprintPage; /** Where they pick its work, while the plan can change. */ pick?: string; /** For someone on the team: who they are, so it can call them by their first name. Without it someone only reads. */ people?: readonly { member: string; name: string }[]; /** Of the team, in a repo that it shares. */ labels?: string[] }) {
  if (!work) return null;
  const { url, weeks, also, unseen } = work;
  const { issues, rest } = issuesOf(work, waits);
  const over = stage === "finished";
  const needs = over ? null : needsSomeone(issues);
  const called = calledOf(people ?? []);
  return (
    <AdvancementCard id={`issues-${id}`} title="Issues" wide help={people && <HelpIcon about="the issues of a sprint" />}>
      {issues.length === 0 ? (
        <p className="text-muted-foreground">{over ? "Nothing was planned." : pick ? <>Nothing is planned yet. <Link href={pick} className={LINK}>Pick the work</Link>.</> : "Nothing is planned."}</p>
      ) : (
        <>
          <p>{issues.filter(({ is }) => is === "done").length} of {issues.length} done.{needs && <> {needs.start && <strong className="font-semibold">{needs.start}</strong>}{needs.rest}</>}</p>
          <IssuesTable label="Issues of this sprint" issues={issues} notes={(issue) => (over ? [] : notesOf(issue, people !== undefined))} />
        </>
      )}
      {!over && <PlanWarnings waits={rest} writes={people !== undefined} />}
      {also.length > 0 && (
        <div className="grid gap-1 border-t border-border pt-4">
          <h3 className="font-heading font-semibold">Not one of this sprint&apos;s issues</h3>
          <ul aria-label="Not one of this sprint's issues" className="grid gap-1 text-sm text-muted-foreground">
            {also.map(({ number, title, url: pull, waits: how, by, for: other }) => (
              <li key={number} className="wrap-anywhere"><AppLink href={pull} className={LINK}>{title}</AppLink> #{number}: a pull request{by && ` of ${called(by.member, by.name)}'s`} {other === "done" ? "for an issue that's done" : other ? "for another issue" : "that closes no issue"}. {how}.</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {/* Where a week isn't made yet, its page on GitHub is the list of all of them. */}
        On GitHub: {weeks.map(({ week, url: milestone }, at) => <span key={week}>{at > 0 && ", "}<AppLink href={milestone ?? `${url}/milestones`} className={LINK}>{milestone ? `Week ${week}` : `Make Week ${week}`}</AppLink></span>)}.
        {unseen && " It has more in these milestones than the platform can see. Change something on each older issue, like a label, and it counts here."}
        {labels && labels.length > 0 && <> Something missing? Your team shares its repo, so a feature needs <TeamLabels labels={labels} /> too.</>}
      </p>
    </AdvancementCard>
  );
}
