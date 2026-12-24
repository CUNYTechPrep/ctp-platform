import { Braces, Flag, ListChecks, Megaphone, PenLine } from "lucide-react";
import Link from "next/link";

import { ProgressBadge } from "@/components/homework/progress-badge";
import type { HomeworkWeek, Progress } from "@/lib/homework/fellow";
import type { HomeworkKindName } from "@/lib/homework/problem-files";
import { formatClassTime } from "@/lib/homework/weeks";

const KIND: Record<HomeworkKindName, { label: string; icon: typeof Braces }> = {
  CODE: { label: "Interview problem", icon: Braces },
  WRITING: { label: "Exercise", icon: PenLine },
  TICK: { label: "To do", icon: ListChecks },
  ENTRY: { label: "Self-advocacy", icon: Megaphone },
};

const SETTLED: Progress[] = ["turned-in", "turned-in-late", "excused"];

/** "Due Friday, February 5 at 3:00 PM. 1 of 3 turned in or excused." */
export function weekSummary({ due, items }: HomeworkWeek, showProgress: boolean): string {
  const when = due ? `Due ${formatClassTime(due)}.` : "No due date yet.";
  return showProgress ? `${when} ${items.filter(({ progress }) => SETTLED.includes(progress)).length} of ${items.length} turned in or excused.` : when;
}

/** The things to do in one week, each a link to its page. */
export function WeekItems({ week, showProgress = true, inSection = "" }: { week: HomeworkWeek; showProgress?: boolean; /** For staff, the section they picked. */ inSection?: string }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {week.items.map((item) => {
        const { label, icon: Icon } = KIND[item.kind];
        return (
          <li key={item.slug} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 p-4 hover:bg-muted/60">
            <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm text-muted-foreground">{label}</p>
              <Link href={`/homework/week/${week.week}/${item.slug}${inSection}`} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                {item.title}
              </Link>
              {item.shared && (
                <p className="flex items-center gap-1.5 text-sm">
                  <Flag className="size-3.5 text-primary" aria-hidden="true" /> Picked to share in class
                </p>
              )}
            </div>
            {showProgress && <ProgressBadge progress={item.progress} />}
          </li>
        );
      })}
    </ul>
  );
}
