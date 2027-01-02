import { Circle, CircleCheck, Flag } from "lucide-react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { PageHeader } from "@/components/ctp/page-header";
import type { LiveClass, LiveIssue } from "@/lib/team-plan/live-list";
import { cn } from "@/lib/utils";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_11rem_7.5rem_9rem] md:gap-x-4";
const STATUS = {
  next: { icon: Circle, word: "Next class", color: "text-primary" },
  later: { icon: Circle, word: "Later", color: "text-muted-foreground" },
  "not done": { icon: Flag, word: "Not done", color: "text-destructive" },
  done: { icon: CircleCheck, word: "Done", color: "text-primary" },
} as const;

/** One list for each class that they teach, the next class first. */
export function LiveCodingView({ classes }: { classes: LiveClass[] }) {
  return (
    <div className="grid min-w-0 gap-8">
      <PageHeader title="Live coding" description="What teams gave you to code live in class. Close the issue on GitHub when it's done. A team can take back what isn't." />
      {classes.length === 0 && <p className="text-muted-foreground">You have no class yet.</p>}
      {classes.map(({ id, name, semester, issues }) => {
        const [open, done] = [issues.filter(({ is }) => is !== "done"), issues.filter(({ is }) => is === "done")];
        return (
          <AdvancementCard key={id} id={`class-${id}`} title={`${name}, ${semester}`} wide>
            {open.length === 0 ? <p className="text-muted-foreground">No team gave you anything{done.length > 0 && " else"} yet.</p> : <Issues issues={open} label={`For you to code in ${name}`} />}
            {done.length > 0 && <More text={`Show the ${done.length === 1 ? "one that's" : `${done.length} that are`} done`}><Issues issues={done} label={`Done in ${name}`} /></More>}
          </AdvancementCard>
        );
      })}
    </div>
  );
}

/** On a phone each is a block, with the same parts in it. */
function Issues({ issues, label }: { issues: readonly LiveIssue[]; label: string }) {
  const head = (text: string) => <span role="columnheader">{text}</span>;
  return (
    <div role="table" aria-label={label}>
      <div role="rowgroup" className="max-md:sr-only">
        <div role="row" className={cn("grid pb-2 text-sm font-medium text-muted-foreground", COLUMNS)}>{head("Issue")}{head("Team")}{head("Class")}{head("Status")}</div>
      </div>
      <div role="rowgroup" className="divide-y divide-border border-t border-border">
        {issues.map(({ number, title, url, team, due, week, is }) => {
          const { icon: Icon, word, color } = STATUS[is];
          return (
            <div role="row" key={url} className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-2.5 md:items-center", COLUMNS)}>
              <span role="rowheader" className="min-w-0 wrap-anywhere"><AppLink href={url} className="text-link underline underline-offset-4">{title}</AppLink> <span className="text-muted-foreground">#{number}</span></span>
              <div className="order-3 col-span-2 flex flex-wrap gap-x-1.5 text-sm text-muted-foreground md:order-none md:contents md:text-base">
                <span role="cell" className="min-w-0 wrap-anywhere md:text-foreground">{team}</span>
                <span role="cell" className="max-md:before:content-['·_'] md:text-foreground">{due ? DAY.format(due) : `Week ${week}`}</span>
              </div>
              <span role="cell" className="flex items-center gap-1.5 text-sm font-medium"><Icon aria-hidden="true" className={cn("size-5 shrink-0", color)} />{word}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
