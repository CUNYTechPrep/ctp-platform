import { CalendarDays, Presentation } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { WeekLine } from "@/components/ctp/week-line";
import { WeekItems, weekSummary } from "@/components/homework/week-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { shortDay, weeksOffWords, type ClassLine } from "@/lib/class-docs/line";
import { SYLLABUS } from "@/lib/class-docs/parts";
import type { Syllabus } from "@/lib/class-docs/service";
import type { SyllabusProblem } from "@/lib/class-docs/syllabus-file";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import { formatClassTime } from "@/lib/homework/weeks";

import { DocsFrame, type FrameProps } from "./docs-frame";
import { DraftNotice, weekTitle, WeekText } from "./week-text";

/** The stops, as the line draws them. */
export const stopsOf = ({ stops }: ClassLine, hrefOf: (week: number) => string, drafts: readonly number[] = []) =>
  stops.map(({ week, at, is, weeksOff }) => ({ week, href: hrefOf(week), date: at && shortDay(at), is, breakAfter: weeksOff > 0 ? weeksOffWords(weeksOff) : null, ...(drafts.includes(week) ? { mark: "Draft" } : {}) }));

/** What comes next, in one line. */
export function nextInWords({ stops, phase }: ClassLine, now: Date): string {
  if (phase === "none") return "There are no class dates yet.";
  if (phase === "over") return "The last class was " + formatClassTime(stops.filter(({ at }) => at !== null).at(-1)!.at!) + ".";
  const next = stops.find(({ at }) => at !== null && at > now);
  if (!next) return "This is the last week.";
  const weeksOff = phase === "before" ? 0 : (stops.filter(({ week, at }) => at !== null && week < next.week).at(-1)?.weeksOff ?? 0);
  return `${phase === "before" ? "The first class" : "The next class"} is Week ${next.week}, ${formatClassTime(next.at!)}${weeksOff > 0 ? `, after ${weeksOffWords(weeksOff)}` : ""}.`;
}

type Props = {
  frame: FrameProps;
  description: string;
  syllabus: Syllabus;
  /** What the file has wrong. Empty for everyone who isn't an instructor of the track. */
  problems?: readonly SyllabusProblem[];
  /** The week that's open doesn't say what the class is made of. Only for an instructor of the track. */
  noParts?: boolean;
  /** The homework of the week that's open. Undefined for someone who can't open homework here. */
  homework: HomeworkWeek | null | undefined;
  /** A fellow sees how far they are. */
  showProgress: boolean;
  /** The end of a homework link, for whoever picks a section there. */
  inHomework: string;
  /** The end of an address for a week. */
  hrefOf: (week: number) => string;
  /** Null when it isn't theirs. */
  showHref: string | null;
  now: Date;
};

export function SyllabusView({ frame, description, syllabus: { line, drafts, open }, problems = [], noParts = false, homework, showProgress, inHomework, hrefOf, showHref, now }: Props) {
  const show = showHref && open && (
    <Button asChild variant="outline">
      <Link href={showHref}>
        <Presentation aria-hidden="true" /> Show in class
      </Link>
    </Button>
  );
  return (
    <DocsFrame {...frame} current={SYLLABUS} title="Syllabus" description={description} actions={show}>
      {problems.length > 0 && (
        <Alert className="mb-6 max-w-3xl">
          <p className="mb-1 font-medium">{problems.length === 1 ? "A line of the syllabus file needs a look" : `${problems.length} lines of the syllabus file need a look`}</p>
          <AlertDescription>
            <ul className="grid gap-1">
              {problems.map(({ line: number, message }) => (
                <li key={`${number}-${message}`}>
                  Line {number}: {message}
                </li>
              ))}
            </ul>
            <p className="mt-1">Only instructors get this message.</p>
          </AlertDescription>
        </Alert>
      )}
      {!open ? (
        <EmptyState icon={<CalendarDays aria-hidden="true" />} title="Nothing here yet" body="The weeks show up here once your section has class dates." />
      ) : (
        <>
          <WeekLine stops={stopsOf(line, hrefOf, drafts)} opened={open.week} />
          <p className="mt-5 text-muted-foreground">{nextInWords(line, now)}</p>
          <article aria-labelledby="open-week" className="mt-6 grid gap-5 border-t border-border pt-6">
            <h2 id="open-week" className="min-w-0 font-heading text-2xl font-semibold text-balance">
              {weekTitle(open)}
            </h2>
            {open.text?.draft && <DraftNotice>It isn&apos;t on the screen in class either.</DraftNotice>}
            {noParts && (
              <p className="max-w-3xl text-sm text-muted-foreground">
                The file doesn&apos;t say what this class is made of. Add a line like <code>- Class: Standup, Quiz, Project time</code> under the week&apos;s heading. Only instructors get this message.
              </p>
            )}
            <WeekText week={open} />
            {homework !== undefined && (
              <section aria-labelledby="week-homework" className="grid max-w-3xl gap-3">
                <div>
                  <h3 id="week-homework" className="font-heading text-lg font-semibold">
                    Homework
                  </h3>
                  <p className="text-muted-foreground">{homework ? weekSummary(homework, showProgress) : "There's no homework out for this week."}</p>
                </div>
                {homework && <WeekItems week={homework} showProgress={showProgress} inSection={inHomework} />}
              </section>
            )}
          </article>
        </>
      )}
    </DocsFrame>
  );
}
