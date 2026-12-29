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

/** What a fellow's next level waits for, above their weekly entry. Only they see it. Nothing when there's nothing. */
export function WaitingBox({ waiting: { ladder, classes, missing, late }, userId, now }: { waiting: Waiting; userId: string; now: Date }) {
  if (classes.length + missing.length + late.length === 0) return null;
  return (
    <section aria-labelledby="waiting" className="mb-6 grid max-w-3xl gap-2 rounded-lg border border-border bg-card p-4">
      <h2 id="waiting" className="font-heading text-xl font-semibold">
        {ladder ? "What a promotion waits for" : "Your attendance"}
      </h2>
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
    </section>
  );
}
