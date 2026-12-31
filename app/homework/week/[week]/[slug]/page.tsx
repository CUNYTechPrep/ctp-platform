import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { WaitingBox } from "@/components/attendance/waiting-box";
import { PageHeader } from "@/components/ctp/page-header";
import { DropOldDrafts } from "@/components/homework/drop-old-drafts";
import { LatestAnswer } from "@/components/homework/latest-work";
import { AppMap } from "@/components/homework/app-map";
import { DataAndPackages } from "@/components/homework/data-and-packages";
import { ProblemText } from "@/components/homework/problem-text";
import { StarterCode } from "@/components/homework/starter-code";
import { SolutionBox } from "@/components/homework/solution-box";
import type { TurnInView } from "@/components/homework/turn-in";
import { PitchAndVote } from "@/components/pitches/pitch-and-vote";
import { Tour } from "@/components/tours/tour";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getRouter } from "@/lib/ai/classroom-router";
import { loadWaiting } from "@/lib/badges/own";
import { canReviewSection } from "@/lib/homework/access";
import { ownType } from "@/lib/homework/diagram-types";
import { MAX_ANSWER_CHARS } from "@/lib/homework/drafts";
import { NO_CLAIMS } from "@/lib/homework/entry";
import { loadEntryWork } from "@/lib/homework/entry-work";
import { canStillChange, loadHelpers, loadProblem, loadWeeks, progressOf } from "@/lib/homework/fellow";
import { nextHint } from "@/lib/homework/hints";
import { loadInterview } from "@/lib/homework/interviewer";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { loadKey } from "@/lib/homework/question-keys";
import { loadSolution } from "@/lib/homework/solutions";
import { formatClassTime, weekParam, weekHref } from "@/lib/homework/weeks";
import { datesInWords, untilOf } from "@/lib/pitches/rules";
import { loadPitchPage } from "@/lib/pitches/service";
import { loadTour } from "@/lib/tours/service";
import { cn } from "@/lib/utils";

import { ProblemView } from "./problem-view";

export const metadata: Metadata = { title: "Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** From this week on, the tests start folded, because they answer questions a fellow should ask first. */
const TESTS_FOLDED_FROM_WEEK = 3;

export default async function HomeworkProblemPage({ params, searchParams }: { params: Promise<{ week: string; slug: string }>; searchParams: Promise<Search> }) {
  const { week: weekText, slug } = await params;
  const week = weekParam(weekText);
  if (week === null || !/^[a-z0-9-]+$/.test(slug)) notFound();
  const router = await getRouter();
  const { problem, inWeek, pitchPage, tour, staffKey, helpers, waiting, entryWork, interview, followUps, hints, solution, userId, sectionName, inSection, pickedSection, canWork } = await withHomeworkReader(`/homework/week/${week}/${slug}`, async ({ session, viewer, place, inSection, canWork }, db) => {
    if (!place) notFound();
    const userId = session.user.id;
    const problem = (await loadProblem(db, place, userId, week, slug, !canWork)) ?? notFound();
    const who = { place, userId, itemId: problem.itemId, now: new Date() };
    const chat = await loadInterview(db, { ...who, looking: !canWork }, router !== null);
    const [interview, followUps] = problem.questions ? [null, chat] : [chat, null];
    const hints = canWork && problem.hintsOn && !interview ? await nextHint(db, { ...who, ask: false }) : null;
    const helpers = problem.kind === "ENTRY" ? await loadHelpers(db, place, userId) : [];
    const entryWork = problem.kind === "ENTRY" && canWork ? await loadEntryWork(db, viewer, userId, week, new Date()) : null;
    const waiting = problem.kind === "ENTRY" && canWork ? await loadWaiting(db, { place, userId, now: new Date() }) : null;
    const solution = canWork ? null : await loadSolution(db, viewer, problem.versionId);
    const staffKey = canWork || !problem.questions ? null : await loadKey(db, viewer, problem.versionId);
    const pitchPage = problem.kind === "PITCH" ? { first: await loadPitchPage(db, { ...who, looking: !canWork }, who.now), mayOpenList: !canWork && canReviewSection(viewer, { ...place, id: place.sectionId }) } : null;
    const tour = problem.kind === "TOUR" ? await loadTour(db, { ...who, looking: !canWork }, week) : null;
    // The steps in the bar, after the rest, so the page never needs more connections at once. Only for a fellow.
    const inWeek = canWork ? ((await loadWeeks(db, place, userId, who.now, false, week))[0] ?? notFound()) : null;
    return { problem, inWeek, pitchPage, tour, staffKey, helpers, waiting, entryWork, interview, followUps, hints, solution, userId, sectionName: place.sectionName, inSection, pickedSection: inSection ? place.sectionSlug : undefined, canWork };
  }, firstOf((await searchParams).section));

  const { work, code, due } = problem;
  const now = new Date();
  const missed = problem.quizOver && !work;
  const mode = !canWork ? "look" : problem.quizOver ? "closed" : canStillChange(work?.status ?? null, due, now) ? "work" : "closed";
  const text = (
    <div className="grid min-w-0 content-start gap-6">
      <ProblemText>{problem.prompt}</ProblemText>
      <StarterCode itemId={problem.itemId} slug={problem.slug} starterRepo={problem.starterRepo} startsFrom={problem.startsFrom} inSection={inSection} />
      <DataAndPackages itemId={problem.itemId} inSection={inSection} files={problem.dataFiles} packages={problem.packages} hasCode={code !== null} />
      {problem.appMap && <AppMap map={problem.appMap} />}
      {solution && !tour && (solution.solution || !problem.questions) && <SolutionBox {...solution} />}
    </div>
  );
  const drawn = ownType(problem.diagrams);
  const turnIn: TurnInView = {
    turnedIn: work?.status === "SUBMITTED" && work.submittedAt ? formatClassTime(work.submittedAt) : null,
    due: due && formatClassTime(due),
    pastDue: due !== null && now >= due,
    tick: problem.kind === "TICK",
    excuse: problem.excuse,
    quiz: problem.quiz,
    optional: problem.optional,
    entry: problem.kind === "ENTRY",
  };
  const besideAnswer = !pitchPage && !tour && !missed && (code !== null || problem.diagrams !== "NONE" || interview !== null);
  /** `title` is for an answer beside the problem, which puts the title above that. */
  const answer = (title?: ReactNode) => pitchPage ? (
    <div className="max-w-3xl">
      {pitchPage.mayOpenList && (
        <Link href={`/teaching/projects${inSection}`} className="mb-6 block w-fit font-medium text-link underline underline-offset-4">
          The voting list and the dates of this section
        </Link>
      )}
      <PitchAndVote key={`${userId} ${problem.itemId}`} itemId={problem.itemId} userId={userId} first={pitchPage.first} excuse={problem.excuse} looking={!canWork} />
    </div>
  ) : tour ? (
    <div className="max-w-3xl">
      <Tour key={`${userId} ${problem.itemId}`} itemId={problem.itemId} userId={userId} first={tour} excuse={problem.excuse} looking={!canWork} />
    </div>
  ) : missed ? (
    <Alert>
      <AlertDescription>This quiz is closed, and you have no answers in it. If you missed that class, talk to your TA.</AlertDescription>
    </Alert>
  ) : (
    <LatestAnswer
      // Nothing typed here stays on the page when someone else signs in.
      key={`${userId} ${problem.itemId}`}
      title={problem.title}
      itemId={problem.itemId}
      versionId={problem.versionId}
      userId={userId}
      updatedAt={work?.updatedAt.toISOString() ?? null}
      saveId={work?.saveId ?? null}
      mode={mode}
      drawing={drawn && { answers: work?.answers ?? [], type: drawn }}
      body={work?.body ?? ""}
      maxLength={MAX_ANSWER_CHARS}
      repo={problem.kind === "REPO"}
      questions={problem.questions && { questions: problem.questions, replies: work?.replies ?? {}, results: problem.results, testsFolded: false, staffKey }}
      entry={problem.kind === "ENTRY" ? { claims: work?.claims ?? NO_CLAIMS, before: problem.entries, helpers, work: entryWork } : null}
      interview={interview}
      followUps={followUps}
      hints={hints}
      toClaude={router !== null}
      turnIn={turnIn}
      heading={title}
      beside={besideAnswer ? text : undefined}
      code={code && { drafts: { ...code.starters, ...work?.drafts }, languages: code.languages, tests: code.tests, language: code.language, testsFolded: week >= TESTS_FOLDED_FROM_WEEK }}
    />
  );

  const quizSays = due ? `Closed ${formatClassTime(due)}.` : problem.quizOver ? "This quiz isn't open in your section." : "It's open until your instructor closes it.";
  /** Everything under the bar. A fellow's title goes above the problem, and staff have theirs in the bar. */
  const body = (title?: ReactNode) => besideAnswer ? (
    answer(title)
  ) : (
    <>
      {title && <div className="mb-6">{title}</div>}
      {waiting && <WaitingBox waiting={waiting} userId={userId} now={now} />}
      <div className={cn("grid gap-8", !(entryWork && mode === "work") && "max-w-3xl")}>
        <div className="max-w-3xl">{text}</div>
        {answer()}
      </div>
    </>
  );

  if (inWeek)
    return (
      <>
        {!pitchPage && !tour && <DropOldDrafts />}
        <ProblemView
          // The bar's button never keeps anything of someone else either.
          key={`${userId} ${problem.itemId}`}
          week={inWeek}
          problem={problem}
          progress={progressOf({ submission: work, excuse: problem.excuse, due, now })}
          says={pitchPage ? datesInWords(untilOf(pitchPage.first), now) : problem.quiz ? quizSays : tour && problem.optional ? "This one is optional for you." : null}
          turnIn={pitchPage || tour || missed ? null : turnIn}
          now={now}
        >
          {body}
        </ProblemView>
      </>
    );
  return (
    <div data-folds-menu>
      {!pitchPage && !tour && <DropOldDrafts />}
      <PageHeader
        back={{ href: weekHref(week, pickedSection), text: `Week ${week}` }}
        title={problem.title}
        description={pitchPage ? datesInWords(untilOf(pitchPage.first), now) : problem.quiz ? quizSays : due ? `Due ${formatClassTime(due)}.` : "No due date yet."}
      />
      <Alert className="mb-6">
        <AlertDescription>This is what the {sectionName} section sees. You can try things out, and no work is saved.{interview && " The chat with the interviewer is your own."}</AlertDescription>
      </Alert>
      {body()}
    </div>
  );
}
