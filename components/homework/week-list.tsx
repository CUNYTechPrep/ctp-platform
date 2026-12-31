import { Braces, CircleHelp, Compass, Flag, GitBranch, Lightbulb, ListChecks, Lock, Megaphone, PenLine } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { RouteList, RouteStop } from "@/components/ctp/route-list";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { Badge } from "@/components/ui/badge";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import type { HomeworkKindName } from "@/lib/homework/problem-files";
import { isSettled } from "@/lib/homework/progress";
import { formatClassTime } from "@/lib/homework/weeks";
import { datesInWords } from "@/lib/pitches/rules";

/** What each kind of homework is called, with its icon. */
export const KIND: Record<HomeworkKindName, { label: string; icon: typeof Braces }> = {
  CODE: { label: "Interview problem", icon: Braces },
  WRITING: { label: "Exercise", icon: PenLine },
  TICK: { label: "To do", icon: ListChecks },
  ENTRY: { label: "Self-advocacy", icon: Megaphone },
  REPO: { label: "Interview Prep Task", icon: GitBranch },
  QUESTIONS: { label: "Questions", icon: CircleHelp },
  PITCH: { label: "Project", icon: Lightbulb },
  TOUR: { label: "Tour", icon: Compass },
};

/** "Due Friday, February 5 at 3:00 PM. 1 of 3 turned in or excused." What's optional isn't counted. */
export function weekSummary({ due, items, waiting }: HomeworkWeek, showProgress: boolean): string {
  const required = items.filter(({ optional }) => !optional);
  if (required.length === 0 && items.length + waiting.length > 0 && waiting.every(({ optional }) => optional)) return "Everything here is optional.";
  // A quiz has no due date: it ends when an instructor closes it.
  const onlyQuiz = required.length > 0 && required.every(({ quiz }) => quiz) && waiting.every(({ optional }) => optional);
  const when = onlyQuiz ? "Only a quiz." : due ? `Due ${formatClassTime(due)}.` : "No due date yet.";
  return showProgress && required.length > 0 ? `${when} ${required.filter(({ progress }) => isSettled(progress)).length} of ${required.length} turned in or excused.` : when;
}

/** Over the weeks. A pitch and a ranking are sent with their own button. */
export function HowItSaves({ items }: Pick<HomeworkWeek, "items">) {
  if (items.length === 0) return null;
  return (
    <p className="max-w-prose">
      For the interview problems, part of the code is already there and you write the rest, in TypeScript or Python, whichever you like. Your work saves as you go
      {items.some(({ kind }) => kind === "PITCH") ? ", apart from a project pitch or ranking. Those you save yourself." : "."}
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
          <RouteStop key={item.slug} done={showProgress && isSettled(item.progress)} className="hover:bg-muted/60">
            <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm text-muted-foreground">
                {item.quiz ? (showProgress && !item.notOut && (item.progress === "not-started" || item.progress === "started") ? "Quiz. Open until your instructor closes it" : "Quiz") : label}
                {item.interviewPrep && item.kind !== "REPO" && ", Interview Prep Task"}
                {item.interviewPrep && !showProgress && ". Optional, except on a team without a project"}
              </p>
              <AppLink href={`/homework/week/${week.week}/${item.slug}${inSection}`} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                {item.title}
              </AppLink>
              {item.closes && <p className="text-sm text-muted-foreground">{datesInWords(item.closes, now)}</p>}
              {showProgress && item.ownDue && item.ownDue.getTime() !== week.due?.getTime() && <p className="text-sm text-muted-foreground">Due {formatClassTime(item.ownDue)}, because you joined your team later.</p>}
              {showProgress && item.ownDue === null && !item.optional && week.due && !isSettled(item.progress) && <p className="text-sm text-muted-foreground">No due date yet, because you joined your team later.</p>}
              {item.pickAgain && <p className="text-sm font-medium">A project you picked or pitched isn&apos;t on the list anymore. Open this and rank your choices.</p>}
              {item.shared && (
                <p className="flex items-center gap-1.5 text-sm">
                  <Flag className="size-3.5 text-primary" aria-hidden="true" /> Picked to share in class
                </p>
              )}
            </div>
            {showProgress && item.optional && <Badge variant="outline">Optional</Badge>}
            {showProgress && !(item.optional && item.progress === "not-started") && <ProgressBadge progress={item.progress} />}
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
          {showProgress && first.optional && <Badge variant="outline">Optional</Badge>}
        </RouteStop>
      ))}
    </RouteList>
  );
}
