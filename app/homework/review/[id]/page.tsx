import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GiveFeedback } from "@/components/advancement/give-feedback";
import { eachPart, PartAtEveryLevel } from "@/components/advancement/rubric";
import { PageHeader } from "@/components/ctp/page-header";
import { AppMap } from "@/components/homework/app-map";
import { ClaimLink, ClaimList, EntryList } from "@/components/homework/entry-box";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { InlineCode } from "@/components/homework/inline-code";
import { ProblemText } from "@/components/homework/problem-text";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { QuestionSet } from "@/components/homework/question-set";
import { ReadCode } from "@/components/homework/read-code";
import { ShareFlag } from "@/components/homework/share-flag";
import { SolutionBox } from "@/components/homework/solution-box";
import { PitchText } from "@/components/pitches/pitch-text";
import { DIMENSIONS } from "@/lib/homework/entry";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { scoreInWords, scoreOf } from "@/lib/homework/questions";
import { loadReviewedWork, type ReviewedWork } from "@/lib/homework/review";
import { FLAG_FILTERS } from "@/lib/homework/share-state";
import { loadSolution } from "@/lib/homework/solutions";
import { formatClassTime } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "A fellow's homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

function PitchedWork({ work: { pitch, own, picksHref } }: { work: Pick<ReviewedWork, "pitch" | "own" | "picksHref"> }) {
  return (
    <>
      {pitch ? (
        <div className="grid gap-3 rounded-lg border border-border bg-card p-4">
          <h3 className="break-words font-medium">{pitch.title}</h3>
          <PitchText {...pitch} />
        </div>
      ) : (
        <p>There&apos;s no pitch from {own ? "you" : "them"} now.</p>
      )}
      {!own && <p className="text-sm text-muted-foreground">What someone voted for is only for the instructors and the staff of the track.</p>}
      {picksHref && (
        <Link href={picksHref} className="w-fit font-medium text-link underline underline-offset-4">
          What everyone picked
        </Link>
      )}
    </>
  );
}

export default async function HomeworkSubmissionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  // Set when they came from the list of flagged answers.
  const flagged = firstOf((await searchParams).flagged);
  const work = await withHomeworkReader(`/homework/review/${encodeURIComponent(id)}`, async ({ viewer, canWork }, db) => {
    const work = (await loadReviewedWork(db, viewer, id, new Date())) ?? notFound();
    return { ...work, canWork, solution: work.own ? null : await loadSolution(db, viewer, work.versionId) };
  });
  const when = work.submittedAt ? `Turned in ${formatClassTime(work.submittedAt)}.` : "Not turned in yet. This is their draft so far.";

  // The other pages show the newest cohort, so older work has nothing to go back to.
  const fromList = !work.own && work.sectionSlug && FLAG_FILTERS.some(({ id: filter }) => filter === flagged);
  const back = work.closedId ? { href: `/admin/people/closed/${encodeURIComponent(work.closedId)}`, text: "What's kept of this account" } : !work.current ? null : fromList ? { href: `/homework/share?section=${work.sectionSlug}&kind=${flagged}`, text: "Flagged to share" } : work.own && !work.canWork ? { href: "/me#homework-feed", text: "Your dashboard" } : work.own ? { href: `/homework/week/${work.week}`, text: `Week ${work.week}` } : work.sectionSlug ? { href: `/homework/review?section=${work.sectionSlug}&week=${work.week}`, text: `Week ${work.week}, whole section` } : { href: "/homework/review", text: "Who turned in what" };

  return (
    <div>
      {back && (
        <Link href={back.href} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-4" aria-hidden="true" /> {back.text}
        </Link>
      )}
      <PageHeader title={work.fellow} description={`${work.title}. ${when}${work.optional ? " It's optional for them." : ""}${work.due ? ` ${work.quiz ? "The quiz closed" : "It was due"} ${formatClassTime(work.due)}.` : ""}`} actions={<ProgressBadge progress={work.progress} />} />
      <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
        <div className="grid min-w-0 content-start gap-6">
          <ProblemText>{work.prompt}</ProblemText>
          {work.appMap && <AppMap map={work.appMap} />}
          {work.solution && (work.solution.solution || !work.questions) && <SolutionBox {...work.solution} language={work.code[0]?.language} />}
        </div>
        <div className="grid min-w-0 content-start gap-6">
          <section aria-labelledby="work" className="grid gap-3">
            <h2 id="work" className="font-heading text-xl font-semibold">
              Their work
            </h2>
            {work.questions?.key && <p className="font-medium">{scoreInWords(scoreOf(work.questions.questions, work.questions.replies, work.questions.key))}</p>}
            {work.questions ? <QuestionSet questions={work.questions.questions} replies={work.questions.replies} answerKey={work.questions.key} readOnly /> : work.kind === "CODE" ? <ReadCode drafts={work.code} /> : work.drawn ? <DesignAnswerView answers={work.answers} /> : work.kind === "PITCH" ? <PitchedWork work={work} /> : work.kind === "TICK" ? <p>Nothing to read. They tick this one off.</p> : work.kind === "ENTRY" ? <div className="rounded-lg border border-border bg-card p-4"><ClaimList claims={work.claims} by={work.own ? "you" : work.fellow} asks={work.feedback && work.ladder ? eachPart((part) => <PartAtEveryLevel part={part} />) : undefined} feedback={work.feedback ? Object.fromEntries(DIMENSIONS.map(({ id: part, name }) => [part, <GiveFeedback key={part} fromHomework submissionId={id} check={work.checks[part]} part={part} about={name} empty={work.claims[part].text.trim() === ""} state={work.feedback![part]} />])) : undefined} /></div> : work.kind === "REPO" ? <ClaimLink link={work.body} /> : <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-4">{work.body || "Nothing written yet."}</p>}
          </section>
          {work.share && <ShareFlag submissionId={id} fellow={work.fellow} note={work.share.note} left={work.share.left} />}
          <EntryList title="Entries from other weeks" entries={work.entries} by={work.own ? "you" : work.fellow} />
          {work.hints.length > 0 && (
            <section aria-labelledby="hints" className="grid gap-3">
              <h2 id="hints" className="font-heading text-xl font-semibold">
                {work.own ? "Hints you got" : "Hints they got"}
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
