import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { KudosCard } from "@/components/homework/kudos-card";
import { FilterLinks } from "@/components/homework/filter-links";
import { TokenTable } from "@/components/homework/token-table";
import { FromBefore, OwnWeeks, StillOpen } from "@/components/homework/own-weeks";
import { HowItSaves, WeekItems, weekSummary } from "@/components/homework/week-list";
import { Button } from "@/components/ui/button";
import { loadHomeworkTokens } from "@/lib/ai/token-use";
import { loadOwnAdvancement } from "@/lib/badges/own";
import { newestPlaces } from "@/lib/homework/access";
import { loadFromBefore } from "@/lib/homework/feed";
import { loadWeeks } from "@/lib/homework/fellow";
import { WHO_READS_HOMEWORK } from "@/lib/homework/who-reads";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { semestersToPublish } from "@/lib/homework/publishing";
import { weekParam } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Every week that is out, the current one first.
export default async function HomeworkPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { section, week } = await searchParams;
  const picked = firstOf(section);
  const opened = weekParam(firstOf(week) ?? "");
  const { place, droppedOut, sections, inSection, canWork, weeks, before, login, reviews, tokens, advancement } = await withHomeworkReader("/homework", async ({ session, viewer, place, sections, inSection, canWork }, db) => {
    const publishes = semestersToPublish(viewer);
    return {
    place,
    droppedOut: viewer.droppedOut,
    sections,
    inSection,
    canWork,
    reviews: newestPlaces(viewer).some(({ role }) => role !== "FELLOW"),
    // Null for everyone who isn't an instructor.
    tokens: publishes.length > 0 ? await loadHomeworkTokens(db, publishes) : null,
    login: session.user.githubLogin,
    advancement: canWork ? await loadOwnAdvancement(db, { viewer, userId: session.user.id, now: new Date() }) : null,
    weeks: place ? await loadWeeks(db, place, session.user.id, new Date(), !canWork) : [],
    before: place && canWork ? await loadFromBefore(db, place, session.user.id) : [],
    };
  }, picked);

  if (!place) {
    return (
      <div>
        <PageHeader title="Homework" />
        <EmptyState
          icon={<NotebookPen aria-hidden="true" />}
          title={droppedOut ? "You're not in a cohort right now" : "You're not in a section yet"}
          body={droppedOut ? <>What you turned in is <Link href="/me/homework" className="text-link underline underline-offset-4">on your dashboard</Link>.</> : login ? `Homework shows up here once your section has your GitHub login, ${login}. Ask your instructor to check it.` : "Homework is for people who sign in with GitHub. Sign in that way, or ask your instructor."}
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
  const sprint = advancement?.gave.find(({ is }) => is === "open");
  const ordered = [...weeks.filter(({ current }) => current), ...weeks.filter(({ current }) => !current).reverse()];
  return (
    <div>
      <PageHeader title="Homework" description={canWork ? `Your section meets ${place.sectionName}.` : `You're looking at what the ${place.sectionName} section sees.`} note={canWork && <WhoSeesIt quiet open>{WHO_READS_HOMEWORK}</WhoSeesIt>} actions={links} />
      {sections.length > 1 && (
        <div className="mb-6">
          <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: `/homework?section=${slug}`, text: name, current: slug === place.sectionSlug }))} />
        </div>
      )}
      {sprint && advancement?.entry && <KudosCard sprint={sprint} entry={advancement.entry} />}
      {ordered.length === 0 ? (
        <EmptyState icon={<NotebookPen aria-hidden="true" />} title="Nothing here yet" body="The first week shows up here when it's ready." />
      ) : (
        <div className="grid max-w-3xl gap-10">
          <HowItSaves items={ordered.flatMap(({ items }) => items)} />
          {canWork && <StillOpen weeks={weeks} />}
          {canWork ? <OwnWeeks weeks={ordered} opened={opened} /> : ordered.map((week) => (
            <section key={week.week} aria-labelledby={`week-${week.week}`} className="grid gap-3">
              <div>
                <h2 id={`week-${week.week}`} className="scroll-mt-20 font-heading text-xl font-semibold">
                  Week {week.week}
                  {week.current && <span className="font-sans text-base font-normal text-muted-foreground">, this week</span>}
                </h2>
                <p className="text-muted-foreground">{weekSummary(week, false)}</p>
              </div>
              <WeekItems week={week} showProgress={false} inSection={inSection} />
            </section>
          ))}
        </div>
      )}
      <FromBefore work={before} />
      {canWork && (
        <p className="mt-12 text-muted-foreground">
          What you used of Claude&apos;s help today, and what&apos;s left, is on{" "}
          <Link href="/me/ai" className="text-link underline underline-offset-4">Your AI</Link>.
        </p>
      )}
      {tokens && <TokenTable items={tokens} />}
    </div>
  );
}
