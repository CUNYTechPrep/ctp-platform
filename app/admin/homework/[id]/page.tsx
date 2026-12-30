import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { Answer } from "@/components/homework/answer";
import { AppMap } from "@/components/homework/app-map";
import { InlineCode } from "@/components/homework/inline-code";
import { DataAndPackages } from "@/components/homework/data-and-packages";
import { StarterCode } from "@/components/homework/starter-code";
import { ProblemText } from "@/components/homework/problem-text";
import { PublishButton } from "@/components/homework/publish-button";
import { QuizControl } from "@/components/homework/quiz-control";
import { SolutionBox } from "@/components/homework/solution-box";
import { Badge } from "@/components/ui/badge";
import { ownType } from "@/lib/homework/diagram-types";
import { MAX_ANSWER_CHARS } from "@/lib/homework/drafts";
import { NO_CLAIMS } from "@/lib/homework/entry";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { loadVersionPreview } from "@/lib/homework/publishing";
import { loadKey } from "@/lib/homework/question-keys";
import { loadSolution } from "@/lib/homework/solutions";

export const metadata: Metadata = { title: "Homework preview | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function AdminHomeworkPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const version = await withHomeworkReader(`/admin/homework/${encodeURIComponent(id)}`, async ({ viewer }, db) => ({ ...((await loadVersionPreview(db, viewer, id)) ?? notFound()), solution: await loadSolution(db, viewer, id), staffKey: await loadKey(db, viewer, id) }));
  const { code, staffNotes, solution, staffKey, quiz } = version;
  const drawn = ownType(version.diagrams);

  return (
    <div>
      <Link href="/admin/homework" className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> All homework
      </Link>
      <PageHeader
        title={version.title}
        description={`Week ${version.week}, version ${version.number}. In the sheet: ${version.sheetHeading}.${version.interviewPrep ? " It's only required on a team without a project, and optional for everyone else who gets it." : ""}${version.opensAfter ? ` Each fellow gets it once they turn in “${version.opensAfter}”.` : ""}`}
        actions={quiz ? undefined : version.published || version.replaced ? <Badge variant="outline">{version.published ? "Out" : "A newer version is out"}</Badge> : <PublishButton versionId={version.versionId} title={version.title} sections={version.sections.filter(({ out }) => !out)} />}
      />
      {quiz && <QuizControl itemId={quiz.itemId} versionId={version.versionId} title={version.title} sections={quiz.sections} canOpen={!version.replaced} />}
      <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
        <div className="grid min-w-0 content-start gap-6">
          <ProblemText>{version.prompt}</ProblemText>
          <StarterCode itemId={version.itemId} versionId={version.versionId} slug={version.slug} starterRepo={version.starterRepo} startsFrom={version.startsFrom} />
          <DataAndPackages itemId={version.itemId} versionId={version.versionId} files={version.dataFiles} packages={version.packages} hasCode={code !== null} />
          {version.appMap && <AppMap map={version.appMap} />}
          {solution && (solution.solution || !version.questions) && <SolutionBox {...solution} />}
        </div>
        <div className="grid min-w-0 content-start gap-8">
          {version.kind !== "TICK" && version.kind !== "PITCH" && (
            <Answer
              key={version.versionId}
              title={version.title}
              // Nothing is saved from here, so it doesn't matter whose page this is.
              itemId={version.versionId}
              versionId={version.versionId}
              userId=""
              updatedAt={null}
              mode="look"
              drawing={drawn && { answers: [], type: drawn }}
              body=""
              maxLength={MAX_ANSWER_CHARS}
              repo={version.kind === "REPO"}
              questions={version.questions && { questions: version.questions, replies: {}, results: null, testsFolded: false, staffKey }}
              entry={version.kind === "ENTRY" ? { claims: NO_CLAIMS, before: [], helpers: [] } : null}
              code={code && { drafts: code.starters, languages: code.languages, tests: code.tests, language: code.language, testsFolded: false }}
              interview={null}
              hints={null}
              toClaude={false}
              turnIn={{ turnedIn: null, due: null, pastDue: false, tick: false, excuse: null }}
            />
          )}
          {staffNotes && (
            <section aria-labelledby="staff-hints" className="grid gap-3 rounded-lg border border-border bg-muted/40 p-4">
              <h2 id="staff-hints" className="font-heading text-xl font-semibold">
                Hints, only you see these here
              </h2>
              <ol className="grid gap-4">
                {staffNotes.hints.map(({ tier, note, writtenHint }) => (
                  <li key={tier} className="grid gap-1">
                    <span className="text-sm font-semibold">Hint {tier}</span>
                    <p>
                      <InlineCode>{writtenHint}</InlineCode>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Note: <InlineCode>{note}</InlineCode>
                    </p>
                  </li>
                ))}
              </ol>
              {staffNotes.neverSay.length > 0 && <p className="text-sm text-muted-foreground">Never say: {staffNotes.neverSay.join(", ")}</p>}
            </section>
          )}
          {staffNotes?.interview && (
            <section aria-labelledby="staff-interview" className="grid gap-4 rounded-lg border border-border bg-muted/40 p-4">
              <h2 id="staff-interview" className="font-heading text-xl font-semibold">
                What the interviewer works from
              </h2>
              <dl className="grid gap-3">
                {staffNotes.interview.facts.map(({ question, answer }) => (
                  <div key={question}>
                    <dt className="font-semibold">
                      <InlineCode>{question}</InlineCode>
                    </dt>
                    <dd>
                      <InlineCode>{answer}</InlineCode>
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="grid gap-1">
                <h3 className="font-semibold">It hands these back</h3>
                <ul className="list-disc pl-6">
                  {staffNotes.interview.theirsToDecide.map((question) => (
                    <li key={question}>
                      <InlineCode>{question}</InlineCode>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-1">
                <h3 className="font-semibold">After “I&apos;m done”</h3>
                <ol className="list-decimal pl-6">
                  {staffNotes.interview.closingQuestions.map((question) => (
                    <li key={question}>
                      <InlineCode>{question}</InlineCode>
                    </li>
                  ))}
                </ol>
                <p className="text-sm text-muted-foreground">
                  Note: <InlineCode>{staffNotes.interview.closingNote}</InlineCode>
                </p>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
