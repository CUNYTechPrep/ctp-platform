import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { Answer } from "@/components/homework/answer";
import { AppMap } from "@/components/homework/app-map";
import { ProblemText } from "@/components/homework/problem-text";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MAX_ANSWER_CHARS } from "@/lib/homework/drafts";
import { canStillChange, loadProblem, progressOf } from "@/lib/homework/fellow";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { formatClassTime, weekParam } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "Homework | CTP Spring Platform" };

export const dynamic = "force-dynamic";

/** From this week on, the tests start folded, because they answer questions a fellow should ask first. */
const TESTS_FOLDED_FROM_WEEK = 3;

export default async function HomeworkProblemPage({ params }: { params: Promise<{ week: string; slug: string }> }) {
  const { week: weekText, slug } = await params;
  const week = weekParam(weekText);
  if (week === null || !/^[a-z0-9-]{1,100}$/.test(slug)) notFound();
  const { problem, canWork } = await withHomeworkReader(`/homework/week/${week}/${slug}`, async ({ session, place, canWork }, db) => {
    if (!place) notFound();
    return { problem: (await loadProblem(db, place, session.user.id, week, slug)) ?? notFound(), canWork };
  });

  const { work, code, due } = problem;
  const mode = !canWork ? "look" : canStillChange(work?.status ?? null, due, new Date()) ? "work" : "closed";
  const answer = (
    <Answer
      key={problem.itemId}
      itemId={problem.itemId}
      updatedAt={work?.updatedAt.toISOString() ?? null}
      mode={mode}
      body={work?.body ?? ""}
      maxLength={MAX_ANSWER_CHARS}
      code={code && { drafts: { ...code.starters, ...work?.drafts }, tests: code.tests, language: code.language, testsFolded: week >= TESTS_FOLDED_FROM_WEEK }}
    />
  );

  return (
    <div>
      <Link href={`/homework/week/${week}`} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> Week {week}
      </Link>
      <PageHeader
        title={problem.title}
        description={due ? `Due ${formatClassTime(due)}.` : "No due date yet."}
        actions={canWork ? <ProgressBadge progress={progressOf(work, due)} /> : undefined}
      />
      {!canWork && (
        <Alert className="mb-6">
          <AlertDescription>This is what fellows see. You can try the code box, and nothing you type is saved.</AlertDescription>
        </Alert>
      )}
      {code ? (
        <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
          <div className="grid min-w-0 content-start gap-6">
            <ProblemText>{problem.prompt}</ProblemText>
            {problem.appMap && <AppMap map={problem.appMap} />}
          </div>
          {answer}
        </div>
      ) : (
        <div className="grid max-w-3xl gap-8">
          <ProblemText>{problem.prompt}</ProblemText>
          {answer}
        </div>
      )}
    </div>
  );
}
