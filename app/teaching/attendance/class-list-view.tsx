import { CalendarDays } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { Badge } from "@/components/ui/badge";
import type { ClassInList } from "@/lib/attendance/service";
import { EARLY } from "@/lib/attendance/marks";
import { currentWeek, shortClassTime } from "@/lib/homework/weeks";

import { HowItWorks } from "./how-it-works";
import { RulesCard, type RulesOfSection } from "./rules-card";

type Named = { slug: string; name: string };

const stateOf = ({ confirmed, marked, unmarked, startsAt }: ClassInList, now: Date) => (confirmed ? (unmarked > 0 ? `Confirmed, ${unmarked} not marked` : "Confirmed") : startsAt > now ? "Coming up" : marked ? "Not confirmed yet" : "Not marked");

/** Every class of one section, to mark it or to excuse someone ahead. */
export function ClassListView({ sections, section, classes, rules, now, madeUp = false }: { sections: Named[]; section: Named; classes: ClassInList[]; rules: RulesOfSection; now: Date; /** There's a made-up class to try here. */ madeUp?: boolean }) {
  // From when its marks can start. Homework goes by the class itself.
  const current = currentWeek(classes, new Date(now.getTime() + EARLY));
  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: "/me", text: "Your dashboard" }} title="Attendance" description={`${section.name}. Mark who's there, and confirm the class so it counts.`} />
      <p className="-mt-4 mb-6">
        <HowItWorks />
      </p>
      {sections.length > 1 && (
        <div className="mb-6">
          <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: `/teaching/attendance?section=${slug}`, text: name, current: slug === section.slug }))} />
        </div>
      )}
      {classes.length === 0 ? (
        <EmptyState icon={<CalendarDays aria-hidden="true" />} title="No classes yet" body="A section's classes come from the file an instructor imports." />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {classes.map((one) => (
            <li key={one.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4">
              <div>
                <Link href={`/teaching/attendance/${one.id}`} className="font-medium text-link underline underline-offset-4">
                  Week {one.week}
                </Link>
                {one.week === current && <Badge className="ml-2">{one.startsAt.getTime() - EARLY > now.getTime() ? "Next" : "Now"}</Badge>}
                <p className="text-sm text-muted-foreground">
                  {shortClassTime(one.startsAt)}, {one.inPerson ? "in person" : "remote"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {one.asked > 0 && <Badge variant="outline">{one.asked} asked to be excused</Badge>}
                {one.excusedAhead > 0 && <Badge variant="outline">{one.excusedAhead} excused ahead</Badge>}
                <span>{stateOf(one, now)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <RulesCard key={rules.sectionId} rules={rules} />
      {madeUp && (
        <p className="mt-6">
          <Link href="/teaching/attendance/made-up" className="font-medium text-link underline underline-offset-4">
            Try a made-up class
          </Link>{" "}
          to see the page while a meeting runs.
        </p>
      )}
    </div>
  );
}
