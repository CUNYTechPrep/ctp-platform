import { Braces, CircleHelp, Flag, GitBranch, Lightbulb, ListChecks, Lock, Megaphone, PenLine } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { RouteList, RouteStop } from "@/components/ctp/route-list";
import { ProgressBadge } from "@/components/homework/progress-badge";
import type { HomeworkWeek, Progress } from "@/lib/homework/fellow";
import type { HomeworkKindName } from "@/lib/homework/problem-files";
import { formatClassTime } from "@/lib/homework/weeks";
import { datesInWords } from "@/lib/pitches/rules";

/** What each kind of homework is called, with its icon. */
export const KIND: Record<HomeworkKindName, { label: string; icon: typeof Braces }> = {
  CODE: { label: "Interview problem", icon: Braces },
  WRITING: { label: "Exercise", icon: PenLine },
  TICK: { label: "To do", icon: ListChecks },
  ENTRY: { label: "Self-advocacy", icon: Megaphone },
  REPO: { label: "Small task", icon: GitBranch },
  QUESTIONS: { label: "Questions", icon: CircleHelp },
  PITCH: { label: "Project", icon: Lightbulb },
};

const SETTLED: Progress[] = ["turned-in", "turned-in-late", "excused"];

/** "Due Friday, February 5 at 3:00 PM. 1 of 3 turned in or excused." */
export function weekSummary({ due, items }: HomeworkWeek, showProgress: boolean): string {
  const when = due ? `Due ${formatClassTime(due)}.` : "No due date yet.";
  return showProgress && items.length > 0 ? `${when} ${items.filter(({ progress }) => SETTLED.includes(progress)).length} of ${items.length} turned in or excused.` : when;
}

/** Over the list of one week. A pitch and a vote are sent with their own button. */
export function HowItSaves({ items }: Pick<HomeworkWeek, "items">) {
  return (
    <p className="mb-6 max-w-prose">
      For the interview problems, part of the code is already there and you write the rest, in TypeScript or Python, whichever you like. Your work saves as you go
      {items.some(({ kind }) => kind === "PITCH") ? ", apart from a project pitch or vote. Those you save yourself." : "."}
    </p>
  );
}

/** The things to do in one week, each a link to its page. A stop fills in once it's turned in or excused. */
export function WeekItems({ week, showProgress = true, inSection = "", now = new Date() }: { week: HomeworkWeek; now?: Date; showProgress?: boolean; /** For staff, the section they picked. */ inSection?: string }) {
  return (
    <RouteList>
      {week.items.map((item) => {
        const { label, icon: Icon } = KIND[item.kind];
        return (
          <RouteStop key={item.slug} done={showProgress && SETTLED.includes(item.progress)} className="hover:bg-muted/60">
            <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm text-muted-foreground">
                {item.quiz ? "Quiz" : label}
                {item.interviewPrep && ", interview prep"}
              </p>
              <AppLink href={`/homework/week/${week.week}/${item.slug}${inSection}`} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                {item.title}
              </AppLink>
              {item.closes && <p className="text-sm text-muted-foreground">{datesInWords(item.closes, now)}</p>}
              {item.shared && (
                <p className="flex items-center gap-1.5 text-sm">
                  <Flag className="size-3.5 text-primary" aria-hidden="true" /> Picked to share in class
                </p>
              )}
            </div>
            {showProgress && <ProgressBadge progress={item.progress} />}
          </RouteStop>
        );
      })}
      {week.waiting.map((first) => (
        <RouteStop key={`${first.week} ${first.slug}`} className="hover:bg-muted/60">
          <Lock className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-sm text-muted-foreground">Not open yet</p>
            <p>
              Part 2 opens here once you turn in{" "}
              <AppLink href={`/homework/week/${first.week}/${first.slug}${inSection}`} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                {first.title}
              </AppLink>
              .
            </p>
          </div>
        </RouteStop>
      ))}
    </RouteList>
  );
}
