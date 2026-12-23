import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { AppMap } from "@/components/homework/app-map";
import { ClaimList, EntryList } from "@/components/homework/entry-box";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { InlineCode } from "@/components/homework/inline-code";
import { ProblemText } from "@/components/homework/problem-text";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { ReadCode } from "@/components/homework/read-code";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { loadReviewedWork } from "@/lib/homework/review";
import { formatClassTime } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "A fellow's homework | CTP Spring Platform" };

export const dynamic = "force-dynamic";

export default async function HomeworkSubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const work = await withHomeworkReader(`/homework/review/${encodeURIComponent(id)}`, async ({ viewer }, db) => (await loadReviewedWork(db, viewer, id, new Date())) ?? notFound());
  const when = work.submittedAt ? `Turned in ${formatClassTime(work.submittedAt)}.` : "Not turned in yet. This is their draft so far.";

  // The other pages show the newest cohort, so older work has nothing to go back to.
  const back = !work.current ? null : work.own ? { href: `/homework/week/${work.week}`, text: `Week ${work.week}` } : work.sectionSlug ? { href: `/homework/review?section=${work.sectionSlug}&week=${work.week}`, text: `Week ${work.week}, whole section` } : { href: "/homework/review", text: "Who turned in what" };

  return (
    <div>
      {back && (
        <Link href={back.href} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-4" aria-hidden="true" /> {back.text}
        </Link>
      )}
      <PageHeader title={work.fellow} description={`${work.title}. ${when}${work.due ? ` It was due ${formatClassTime(work.due)}.` : ""}`} actions={<ProgressBadge progress={work.progress} />} />
      <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
        <div className="grid min-w-0 content-start gap-6">
          <ProblemText>{work.prompt}</ProblemText>
          {work.appMap && <AppMap map={work.appMap} />}
        </div>
        <div className="grid min-w-0 content-start gap-6">
          <section aria-labelledby="work" className="grid gap-3">
            <h2 id="work" className="font-heading text-xl font-semibold">
              Their work
            </h2>
            {work.kind === "CODE" ? <ReadCode drafts={work.code} /> : work.drawn ? <DesignAnswerView answers={work.answers} /> : work.kind === "TICK" ? <p>Nothing to read. They tick this one off.</p> : work.kind === "ENTRY" ? <div className="rounded-lg border border-border bg-card p-4"><ClaimList claims={work.claims} /></div> : <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-4">{work.body || "Nothing written yet."}</p>}
          </section>
          <EntryList title="Entries from other weeks" entries={work.entries} />
          {work.hints.length > 0 && (
            <section aria-labelledby="hints" className="grid gap-3">
              <h2 id="hints" className="font-heading text-xl font-semibold">
                Hints you got
              </h2>
              <ol className="grid list-decimal gap-2 pl-6">
                {work.hints.map(({ tier, text }) => (
                  <li key={tier}>
                    <InlineCode>{text}</InlineCode>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
