import { Lock } from "lucide-react";
import Link from "next/link";

import { AppLink } from "@/components/ctp/app-link";
import { ProgressBadge } from "@/components/homework/progress-badge";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import { isSettled, missedIt, stillOpen } from "@/lib/homework/progress";
import { shortClassTime } from "@/lib/homework/weeks";
import { datesInWords } from "@/lib/pitches/rules";

const SHOWN = 5;

/** What a fellow still has to do for this week, without what's optional, and how much is left from before. The full list is on Homework. */
export function ThisWeek({ weeks, now = new Date() }: { weeks: HomeworkWeek[]; now?: Date }) {
  const week = weeks.find(({ current }) => current);
  const left = (week?.items ?? []).filter((item) => !item.optional && !item.notOut && (item.pickAgain || !isSettled(item.progress)) && !missedIt(item));
  // A quiz of another week is open until an instructor closes it, and the votes for a project and the team tour until their own date.
  const others = weeks.filter((one) => one !== week).flatMap((one) => one.items.filter(({ optional, quiz, notOut, closes, ownDue, pickAgain, progress }) => !optional && !notOut && (pickAgain || ((quiz || closes || ownDue !== undefined) && (progress === "not-started" || progress === "started")))).map((item) => ({ of: one.week, item })));
  // A quiz can end at any moment in class, so it's first.
  const open = [...others, ...left.map((item) => ({ of: week!.week, item }))].sort((a, b) => Number(b.item.quiz) - Number(a.item.quiz));
  const waiting = week?.waiting.filter(({ optional }) => !optional) ?? [];
  const before = stillOpen(weeks).filter((one) => one.week !== week?.week);
  const from = new Intl.ListFormat("en").format([...new Set(before.map((one) => `Week ${one.week}`))]);
  return (
    <section aria-labelledby="this-week" className="grid gap-3">
      <div>
        <h2 id="this-week" className="font-heading text-xl font-semibold">
          This week
        </h2>
        <p className="text-muted-foreground">
          {!week || week.items.length + week.waiting.length === 0 ? "No homework is out for this week yet." : left.length + waiting.length === 0 ? `Everything that's open for Week ${week.week} is in.` : waiting.length === 0 && left.every(({ quiz }) => quiz) ? `Only the quiz is left for Week ${week.week}.` : week.due ? `Due ${shortClassTime(week.due)}` : "No due date yet"}
        </p>
      </div>
      {open.length + waiting.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
          {open.slice(0, SHOWN).map(({ of, item }) => (
            <li key={`${of} ${item.slug}`} className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 hover:bg-muted/60">
              <div className="min-w-0">
                <AppLink href={`/homework/week/${of}/${item.slug}`} className="font-medium break-words after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {item.title}
                </AppLink>
                {item.quiz && <p className="text-sm text-muted-foreground">Quiz{of !== week?.week && ` from Week ${of}`}. Open until your instructor closes it.</p>}
                {item.closes && <p className="text-sm text-muted-foreground">{of !== week?.week && `From Week ${of}. `}{datesInWords(item.closes, now)}</p>}
                {item.ownDue && item.ownDue.getTime() !== week?.due?.getTime() && <p className="text-sm text-muted-foreground">Due {shortClassTime(item.ownDue)}</p>}
                {item.ownDue === null && week?.due && <p className="text-sm text-muted-foreground">No due date yet</p>}
                {item.pickAgain && <p className="text-sm font-medium">A project you picked or pitched isn&apos;t on the list anymore. Open this and rank your choices.</p>}
              </div>
              <ProgressBadge progress={item.progress} />
            </li>
          ))}
          {waiting.map((first) => (
            <li key={`${first.week} ${first.slug}`} className="relative flex items-center gap-x-3 p-4 hover:bg-muted/60">
              <Lock className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p>Part 2 opens once you turn in Part 1.</p>
                <AppLink href={`/homework/week/${first.week}/${first.slug}`} className="text-sm break-words text-link after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {first.title}
                </AppLink>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open.length > SHOWN && (
        <p>
          <Link href="/homework" className="text-link underline underline-offset-4">{open.length - SHOWN} more</Link>
        </p>
      )}
      {before.length > 0 && (
        <p>
          <Link href="/homework" className="text-link underline underline-offset-4">
            {before.length} still open from {from}
          </Link>
        </p>
      )}
    </section>
  );
}
