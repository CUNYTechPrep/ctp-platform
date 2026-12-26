import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { WeekItems, weekSummary } from "@/components/homework/week-list";
import { Button } from "@/components/ui/button";
import { loadHomeworkTokens, loadOwnTokens } from "@/lib/ai/token-use";
import { newestPlaces } from "@/lib/homework/access";
import { loadWeeks } from "@/lib/homework/fellow";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyOf } from "@/lib/ai/code-keys";
import { loadLimitsToday } from "@/lib/homework/limits-today";
import { cohortsToPublish } from "@/lib/homework/publishing";

import { OwnCodeUse } from "./code-use";
import { DayLimits } from "./day-limits";
import { OwnTokens, TokenTable } from "./token-table";

export const metadata: Metadata = { title: "Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Every week that is out, the current one first.
export default async function HomeworkPage({ searchParams }: { searchParams: Promise<Search> }) {
  const picked = firstOf((await searchParams).section);
  const { place, sections, inSection, canWork, weeks, login, reviews, tokens, ownTokens, limits, codeKey } = await withHomeworkReader("/homework", async ({ session, viewer, place, sections, inSection, canWork }, db) => {
    const publishes = cohortsToPublish(viewer);
    return {
    place,
    sections,
    inSection,
    canWork,
    reviews: newestPlaces(viewer).some(({ role }) => role !== "FELLOW"),
    // Null for everyone who isn't an instructor.
    tokens: publishes.length > 0 ? await loadHomeworkTokens(db, publishes) : null,
    ownTokens: place && canWork ? await loadOwnTokens(db, place.cohortId, session.user.id) : [],
    limits: place && canWork ? await loadLimitsToday(db, session.user.id, new Date()) : null,
    codeKey: place && canWork ? await keyOf(db, session.user.id) : null,
    login: session.user.githubLogin,
    weeks: place ? await loadWeeks(db, place, session.user.id, new Date(), !canWork) : [],
    };
  }, picked);

  if (!place) {
    return (
      <div>
        <PageHeader title="Homework" />
        <EmptyState
          icon={<NotebookPen aria-hidden="true" />}
          title="You're not in a section yet"
          body={login ? `Homework shows up here once your section has your GitHub login, ${login}. Ask your instructor to check it.` : "Homework is for people who sign in with GitHub. Sign in that way, or ask your instructor."}
        />
      </div>
    );
  }

  const links = reviews ? (
    <>
      <Button asChild>
        <Link href={`/homework/review${inSection}`}>Who turned in what</Link>
      </Button>
      {tokens && (
        <Button asChild variant="outline">
          <Link href="/admin/homework">Publish homework</Link>
        </Button>
      )}
    </>
  ) : undefined;
  const codeUse = codeKey && (await getCodeUse());
  const ordered = [...weeks.filter(({ current }) => current), ...weeks.filter(({ current }) => !current).reverse()];
  return (
    <div>
      <PageHeader title="Homework" description={canWork ? `Your section meets ${place.sectionName}.` : `You're looking at what the ${place.sectionName} section sees.`} actions={links} />
      {sections.length > 1 && (
        <div className="mb-6">
          <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: `/homework?section=${slug}`, text: name, current: slug === place.sectionSlug }))} />
        </div>
      )}
      {ordered.length === 0 ? (
        <EmptyState icon={<NotebookPen aria-hidden="true" />} title="Nothing here yet" body="The first week shows up here when it's ready." />
      ) : (
        <div className="grid max-w-3xl gap-10">
          {ordered.map((week) => (
            <section key={week.week} aria-labelledby={`week-${week.week}`} className="grid gap-3">
              <div>
                <h2 id={`week-${week.week}`} className="font-heading text-xl font-semibold">
                  Week {week.week}
                  {week.current && <span className="font-sans text-base font-normal text-muted-foreground">, this week</span>}
                </h2>
                <p className="text-muted-foreground">{weekSummary(week, canWork)}</p>
              </div>
              <WeekItems week={week} showProgress={canWork} inSection={inSection} />
            </section>
          ))}
        </div>
      )}
      {limits && <DayLimits limits={limits} />}
      {codeKey && codeUse && <OwnCodeUse use={codeUse} keyId={codeKey} now={new Date()} />}
      {ownTokens.length > 0 && <OwnTokens items={ownTokens} />}
      {tokens && <TokenTable items={tokens} />}
    </div>
  );
}
