import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { KIND, WeekItems, weekSummary } from "@/components/homework/week-list";
import type { FromBefore as Before } from "@/lib/homework/feed";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import { isSettled, missedIt, stillOpen } from "@/lib/homework/progress";
import { shortClassTime } from "@/lib/homework/weeks";

/** What's past due from any week, the oldest first. What nobody can do anymore, like a quiz that's over, isn't here. */
export function StillOpen({ weeks }: { weeks: HomeworkWeek[] }) {
  const open = stillOpen(weeks);
  if (open.length === 0) return null;
  return (
    <section aria-labelledby="still-open" className="grid gap-3">
      <div>
        <h2 id="still-open" className="font-heading text-xl font-semibold">
          Still open
        </h2>
        <p className="text-muted-foreground">You can still turn these in, or ask to be excused.</p>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        {open.map(({ week, due, item }) => {
          const { label, icon: Icon } = KIND[item.kind];
          return (
            <li key={`${week} ${item.slug}`} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 p-4 hover:bg-muted/60">
              <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1 basis-56">
                <AppLink href={`/homework/week/${week}/${item.slug}`} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {item.title}
                </AppLink>
                <p className="text-sm text-muted-foreground">
                  Week {week}, {label.toLowerCase()}. {due && `Was due ${shortClassTime(due)}.`} {item.startedLate && "Started, not turned in."}
                </p>
              </div>
              <ProgressBadge progress={item.progress} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Nothing in it is left to do here: it's in, optional, excused, over, or up in "Still open". */
const isDone = ({ items, waiting }: HomeworkWeek) => items.length > 0 && waiting.every(({ optional }) => optional) && items.every((item) => !item.pickAgain && (item.optional || isSettled(item.progress) || missedIt(item) || item.progress === "past-due"));

/** A fellow's weeks, the current one first. A week with nothing left to do is one line that opens. */
export function OwnWeeks({ weeks, opened = null }: { weeks: HomeworkWeek[]; /** The one they came back to from its homework. It starts open. */ opened?: number | null }) {
  return weeks.map((week) => {
    const title: ReactNode = (
      <>
        Week {week.week}
        {week.current && <span className="font-sans text-base font-normal text-muted-foreground">, this week</span>}
      </>
    );
    const summary = weekSummary(week, true);
    // It's said in the week too, and that's folded.
    const shared = week.items.filter((item) => item.shared).map(({ title: name }) => name);
    if (isDone(week))
      return (
        <details key={week.week} open={week.week === opened || undefined} className="group rounded-xl border border-border bg-card px-4 text-card-foreground open:border-transparent open:bg-transparent open:px-0">
          <summary className="cursor-pointer py-3 marker:text-muted-foreground">
            <h2 id={`week-${week.week}`} className="inline scroll-mt-20 font-heading text-xl font-semibold">{title}</h2>
            <span className="mt-1 block text-muted-foreground">{summary}</span>
            {shared.length > 0 && <span className="block text-sm">Picked to share in class: {shared.join(", ")}</span>}
          </summary>
          <WeekItems week={week} />
        </details>
      );
    return (
      <section key={week.week} aria-labelledby={`week-${week.week}`} className="grid gap-3">
        <div>
          <h2 id={`week-${week.week}`} className="scroll-mt-20 font-heading text-xl font-semibold">
            {title}
          </h2>
          <p className="text-muted-foreground">{summary}</p>
        </div>
        <WeekItems week={week} />
      </section>
    );
  });
}

/** What they turned in for the section they were in before, to read. */
export function FromBefore({ work }: { work: Before[] }) {
  if (work.length === 0) return null;
  return (
    <section aria-labelledby="from-before" className="mt-10 grid max-w-3xl gap-3">
      <h2 id="from-before" className="font-heading text-xl font-semibold">
        From the section you were in before
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        {work.map(({ id, week, title, submittedAt }) => (
          <li key={id} className="relative p-4 hover:bg-muted/60">
            <AppLink href={`/homework/review/${id}`} className="font-medium break-words after:absolute after:inset-0 hover:underline hover:underline-offset-4">
              {title}
            </AppLink>
            <p className="text-sm text-muted-foreground">
              Week {week}. Turned in {shortClassTime(submittedAt)}.
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
