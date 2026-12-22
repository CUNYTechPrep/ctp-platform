import type { Metadata } from "next";
import { NotebookPen } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { WeekItems, weekSummary } from "@/components/homework/week-list";
import { loadWeeks } from "@/lib/homework/fellow";
import { withHomeworkReader } from "@/lib/homework/page-access";

export const metadata: Metadata = { title: "Homework | CTP Spring Platform" };

export const dynamic = "force-dynamic";

// Every week that is out, the current one first.
export default async function HomeworkPage() {
  const { place, canWork, weeks, login } = await withHomeworkReader("/homework", async ({ session, place, canWork }, db) => ({
    place,
    canWork,
    login: session.user.githubLogin,
    weeks: place ? await loadWeeks(db, place, session.user.id, new Date()) : [],
  }));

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

  const ordered = [...weeks.filter(({ current }) => current), ...weeks.filter(({ current }) => !current).reverse()];
  return (
    <div>
      <PageHeader title="Homework" description={canWork ? `Your section meets ${place.sectionName}.` : `You're looking at what the ${place.sectionName} section sees.`} />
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
              <WeekItems week={week} showProgress={canWork} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
