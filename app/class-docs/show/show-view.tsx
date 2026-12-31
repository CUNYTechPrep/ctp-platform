import { ArrowLeft, ArrowRight, X } from "lucide-react";
import Link from "next/link";

import { SwitchLink } from "@/components/ctp/switch-link";
import { WeekLine, weekSays } from "@/components/ctp/week-line";
import { KIND } from "@/components/homework/week-list";
import { Button } from "@/components/ui/button";
import type { ClassHomework, Syllabus } from "@/lib/class-docs/service";
import { formatClassTime } from "@/lib/homework/weeks";

import { Picked, type Picks } from "../docs-frame";
import { stopsOf } from "../syllabus-view";
import { weekTitle, WeekText } from "../week-text";

type Props = { sectionName: string; picks: Picks; syllabus: Pick<Syllabus, "line" | "open">; homework: ClassHomework | null; hrefOf: (week: number) => string; backHref: string };

/** The syllabus on a projector. The whole class reads along, so nothing in it is about one fellow. */
export function ShowView({ sectionName, picks, syllabus: { line, open }, homework, hrefOf, backHref }: Props) {
  if (typeof window !== "undefined") throw new Error("broken on purpose");
  const at = line.stops.findIndex(({ week }) => week === open?.week);
  const [before, after] = [line.stops[at - 1], at >= 0 ? line.stops[at + 1] : undefined];
  return (
    <div data-plain-screen className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4 [&>div]:mb-0">
        {picks.length > 0 ? <Picked picks={picks} /> : <p className="text-lg text-muted-foreground">{sectionName}</p>}
        <Button asChild variant="outline">
          <Link href={backHref}>
            <X aria-hidden="true" /> Close
          </Link>
        </Button>
      </div>
      {!open ? (
        <h1 className="font-heading text-4xl font-semibold">There are no weeks yet</h1>
      ) : (
        <>
          <WeekLine stops={stopsOf(line, hrefOf)} opened={open.week} large />
          <article className="grid gap-8">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <h1 className="min-w-0 font-heading text-4xl font-semibold text-balance xl:text-6xl">{weekTitle(open)}</h1>
              <nav aria-label="Previous and next week" className="flex flex-wrap gap-3">
                {before && (
                  <Button asChild size="lg" variant="outline">
                    <SwitchLink href={hrefOf(before.week)} says={weekSays(before.week)}>
                      <ArrowLeft aria-hidden="true" /> Week {before.week}
                    </SwitchLink>
                  </Button>
                )}
                {after && (
                  <Button asChild size="lg" variant="outline">
                    <SwitchLink href={hrefOf(after.week)} says={weekSays(after.week)}>
                      Week {after.week} <ArrowRight aria-hidden="true" />
                    </SwitchLink>
                  </Button>
                )}
              </nav>
            </div>
            <WeekText week={open} large />
            {homework && (
              <section aria-labelledby="class-homework" className="grid gap-3 border-t border-border pt-8 text-2xl">
                <h2 id="class-homework" className="font-heading text-3xl font-semibold">
                  Homework
                </h2>
                {homework.items.length === 0 ? (
                  <p>It shows up here when it&apos;s out.</p>
                ) : (
                  <>
                    <p>{homework.due ? `Due ${formatClassTime(homework.due)}` : "No due date yet"}</p>
                    <ul className="grid list-disc gap-2 pl-8">
                      {homework.items.map(({ slug, title, kind, quiz }) => (
                        <li key={slug}>
                          {title} <span className="text-muted-foreground">({(quiz ? "Quiz" : KIND[kind].label).toLowerCase()})</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
          </article>
        </>
      )}
    </div>
  );
}
