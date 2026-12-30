import Link from "next/link";

import { AppLink } from "@/components/ctp/app-link";
import { ProgressBadge } from "@/components/homework/progress-badge";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import { isSettled, missedQuiz, stillOpen } from "@/lib/homework/progress";
import { shortClassTime } from "@/lib/homework/weeks";
import { datesInWords } from "@/lib/pitches/rules";

const SHOWN = 5;

/** What a fellow still has to do for this week, without what's optional, and how much is left from before. The full list is on Homework. */
export function ThisWeek({ weeks, now = new Date() }: { weeks: HomeworkWeek[]; now?: Date }) {
  const week = weeks.find(({ current }) => current);
  const open = week?.items.filter((item) => !item.optional && !isSettled(item.progress) && !missedQuiz(item)) ?? [];
  const before = stillOpen(weeks).filter((one) => one.week !== week?.week);
  const from = new Intl.ListFormat("en").format([...new Set(before.map((one) => `Week ${one.week}`))]);
  return (
    <section aria-labelledby="this-week" className="grid gap-3">
      <div>
        <h2 id="this-week" className="font-heading text-xl font-semibold">
          This week
        </h2>
        <p className="text-muted-foreground">
          {!week || week.items.length + week.waiting.length === 0 ? "No homework is out for this week yet." : open.length === 0 ? `Everything that's open for Week ${week.week} is in.` : week.due ? `Due ${shortClassTime(week.due)}` : "No due date yet"}
        </p>
      </div>
      {week && open.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
          {open.slice(0, SHOWN).map((item) => (
            <li key={item.slug} className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 hover:bg-muted/60">
              <div className="min-w-0">
                <AppLink href={`/homework/week/${week.week}/${item.slug}`} className="font-medium break-words after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {item.title}
                </AppLink>
                {item.closes && <p className="text-sm text-muted-foreground">{datesInWords(item.closes, now)}</p>}
              </div>
              <ProgressBadge progress={item.progress} />
            </li>
          ))}
        </ul>
      )}
      {open.length > SHOWN && (
        <p>
          <Link href="/homework" className="text-link underline underline-offset-4">{open.length - SHOWN} more this week</Link>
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
