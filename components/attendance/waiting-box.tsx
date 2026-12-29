import Link from "next/link";

import { classDay, outcomeInWords } from "@/lib/attendance/marks";
import { MOST_LATE } from "@/lib/badges/ready";
import type { Waiting, WaitingItem } from "@/lib/badges/waiting";

import { AskAboutClass } from "./ask-about-class";

const Items = ({ items, what }: { items: WaitingItem[]; what: string }) =>
  items.map(({ title, week, href, asked }) => (
    <li key={href} className="py-2">
      {what}:{" "}
      <Link href={href} className="font-medium text-link underline underline-offset-4">
        {title}
      </Link>
      , Week {week}.{asked && " You asked to be excused, and it's waiting for an answer."}
    </li>
  ));

/** One line for all of it. */
function inShort({ ladder, classes, missing, late }: Waiting): string {
  if (!ladder) return classes.length === 1 ? "1 class counts as missed" : `${classes.length} classes count as missed`;
  // Late ones are only in it when there are too many for a promotion.
  const count = classes.length + missing.length + late.length;
  return count === 1 ? "1 thing holds up a promotion" : `${count} things hold up a promotion`;
}

/** What a fellow's next level waits for, above their weekly entry. Only they see it. It's one line that opens, and it's open while a class in it needs their word or an answer. Nothing when there's nothing. */
export function WaitingBox({ waiting, userId, now }: { waiting: Waiting; userId: string; now: Date }) {
  const { ladder, classes, missing, late } = waiting;
  if (classes.length + missing.length + late.length === 0) return null;
  return (
    <section aria-labelledby="waiting" className="mb-6 max-w-3xl rounded-lg border border-border bg-card p-4">
      <details open={classes.some(({ ask }) => ask?.status !== "DECLINED")}>
        <summary className="cursor-pointer">
          <h2 id="waiting" className="inline font-heading text-lg font-semibold">
            {inShort(waiting)}
          </h2>
        </summary>
        <div className="mt-2 grid gap-2">
          <ul className="divide-y divide-border">
            {classes.map((one) => (
              <li key={one.id} className="grid gap-2 py-2">
                <p>
                  {outcomeInWords(one, now)}, {classDay(one.startsAt)}.
                </p>
                <AskAboutClass classId={one.id} userId={userId} startsAt={one.startsAt} camera={one.outcome === "camera-unexcused"} ask={one.ask} />
              </li>
            ))}
            <Items items={missing} what="Not turned in" />
            <Items items={late} what="Turned in late" />
          </ul>
          {late.length > 0 && <p className="text-sm text-muted-foreground">Up to {MOST_LATE} late in the last two sprints is fine. With more, a promotion waits until the next sprint.</p>}
          {ladder && <p>Turn in your entry anyway. It counts for your next promotion.</p>}
          <p className="text-sm text-muted-foreground">
            Is something wrong here? Ask your TA.{" "}
            <Link href="/docs/class-attendance" className="text-link underline underline-offset-4">
              How attendance works
            </Link>
          </p>
        </div>
      </details>
    </section>
  );
}
