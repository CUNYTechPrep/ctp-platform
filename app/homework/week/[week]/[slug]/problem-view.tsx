import Link from "next/link";
import type { ReactNode } from "react";

import { BarDue, PageTitle, ThinBar } from "@/components/ctp/top-bar";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { SharedNotice } from "@/components/homework/shared-notice";
import { TurnInButton, TurnInFrame, TurnInWords, type TurnInView } from "@/components/homework/turn-in";
import { Badge } from "@/components/ui/badge";
import type { HomeworkWeek, Problem, Progress } from "@/lib/homework/fellow";
import { stepName, stepsOf } from "@/lib/homework/steps";
import { shortClassTime, weekHref } from "@/lib/homework/weeks";

type OnPage = Pick<Problem, "slug" | "title" | "kind" | "quiz" | "diagrams" | "due" | "optional" | "shared">;

/** A quiz and a project pitch say it in their own words, under the title. */
function dueInBar({ kind, quiz, optional, due }: OnPage, now: Date): string | null {
  if (quiz || optional || kind === "PITCH") return null;
  if (!due) return "No due date yet";
  return `${now >= due ? "Was due" : "Due"} ${shortClassTime(due, now)}`;
}

/**
 * The page of one piece of homework for the fellow who does it. The bar has the week's homework as steps, where this one stands, and the
 * button that turns it in. `children` gets the title and places it, because on a page with two sides it's above the problem and the work starts right under the bar.
 */
export function ProblemView({ week, problem, progress, says = null, turnIn, now, children }: { /** The week it's in, as the page with all the homework has it. */ week: HomeworkWeek; problem: OnPage; progress: Progress; /** When a quiz, a pitch or a ranking closes, in words. */ says?: string | null; /** Null when nothing is turned in from the bar: a pitch, a tour, and a quiz they missed. */ turnIn: TurnInView | null; now: Date; children: (title: ReactNode) => ReactNode }) {
  const { slug, title, kind, optional, shared } = problem;
  const due = dueInBar(problem, now);
  const isEntry = kind === "ENTRY";
  const heading = (
    <div className="grid gap-4">
      <PageTitle
        over={
          <>
            <Link href={weekHref(week.week)} className="text-link underline underline-offset-4">
              Week {week.week}
            </Link>
            , {stepName({ ...problem, drawn: problem.diagrams !== "NONE" }).toLowerCase()}
          </>
        }
        title={title}
        about={
          (says || turnIn || isEntry) && (
            <div className="grid gap-1.5">
              {says && <p>{says}</p>}
              {turnIn && <TurnInWords />}
              {isEntry && (
                <Link href="/me/advancement" className="w-fit font-medium text-link underline underline-offset-4">
                  Your advancement
                </Link>
              )}
            </div>
          )
        }
      />
      {shared && <SharedNotice shared={shared} />}
    </div>
  );
  const page = (
    <div data-folds-menu>
      <ThinBar
        line={{ label: `Homework of Week ${week.week}`, steps: stepsOf(week, slug) }}
        facts={
          <>
            {optional && <Badge variant="outline">Optional</Badge>}
            <ProgressBadge progress={progress} />
            {due && <BarDue>{due}</BarDue>}
          </>
        }
        actions={turnIn && <TurnInButton />}
      />
      {children(heading)}
    </div>
  );
  return turnIn ? <TurnInFrame view={turnIn}>{page}</TurnInFrame> : page;
}
