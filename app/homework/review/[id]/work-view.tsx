
import Link from "next/link";

import { More } from "@/components/advancement/card";
import { FeedbackToRead } from "@/components/advancement/evidence";
import { GiveFeedback } from "@/components/advancement/give-feedback";
import { eachPart, PartAtEveryLevel } from "@/components/advancement/rubric";
import { FoldOnPhone } from "@/components/ctp/fold-on-phone";
import { PageHeader } from "@/components/ctp/page-header";
import { PreviousNext } from "@/components/ctp/previous-next";
import { AppMap } from "@/components/homework/app-map";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { ClaimLink, ClaimList, EntryList } from "@/components/homework/entry-box";
import { InlineCode } from "@/components/homework/inline-code";
import { ProblemText } from "@/components/homework/problem-text";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { QuestionSet } from "@/components/homework/question-set";
import { ReadCode } from "@/components/homework/read-code";
import { ShareFlag } from "@/components/homework/share-flag";
import { SolutionBox } from "@/components/homework/solution-box";
import { PitchText } from "@/components/pitches/pitch-text";
import { goesFor, levelLabel } from "@/lib/badges/badges";
import { DIMENSIONS } from "@/lib/homework/entry";
import type { Solution } from "@/lib/homework/problem-files";
import { scoreInWords, scoreOf } from "@/lib/homework/questions";
import type { ReviewedWork } from "@/lib/homework/review";
import { shortClassTime } from "@/lib/homework/weeks";

type Props = {
  submissionId: string;
  work: ReviewedWork;
  /** Null when there's none, and for whoever may not see it. */
  solution: Solution | null;
  back: { href: string; text: string } | null;
  /** Goes on the end of the links to other fellows, so the way back stays the same. */
  keep?: string;
};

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

function TheirWork({ submissionId, work }: Pick<Props, "submissionId" | "work">) {
  const { kind, questions, feedback } = work;
  if (questions) return <QuestionSet questions={questions.questions} replies={questions.replies} answerKey={questions.key} readOnly />;
  if (kind === "CODE") return <ReadCode drafts={work.code} />;
  if (work.drawn) return <DesignAnswerView answers={work.answers} />;
  if (kind === "TOUR") return <p>{work.submittedAt ? "They did every stop of the tour." : "They haven't done every stop yet."} Nothing they typed on it is saved.</p>;
  if (kind === "PITCH") return <PitchedWork work={work} />;
  if (kind === "TICK") return <p>Nothing to read. They tick this one off.</p>;
  if (kind === "REPO") return <ClaimLink link={work.body} />;
  if (kind !== "ENTRY") return <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-4">{work.body || "Nothing written yet."}</p>;
  const { level } = work;
  const give = feedback && Object.fromEntries(DIMENSIONS.map(({ id: part, name }) => [part, level === null ? <FeedbackToRead key={part} feedback={feedback[part].feedback} by="They read" /> : <GiveFeedback key={part} fromHomework submissionId={submissionId} who={work.fellow} goesFor={goesFor(level)} check={work.checks[part]} part={part} about={`${name}, Week ${work.week}`} empty={work.claims[part].text.trim() === ""} state={feedback[part]} />]));
  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-4">
      {feedback && work.level && <p>{work.fellow} is at {levelLabel(work.level)}, so what you accept counts for {levelLabel(goesFor(work.level))}. Only you, their instructors and the CTP staff see their level here.</p>}
      <ClaimList claims={work.claims} by={work.own ? "you" : work.fellow} asks={feedback && work.ladder ? eachPart((part) => <PartAtEveryLevel part={part} />) : undefined} feedback={give ?? undefined} />
    </div>
  );
}

/** One fellow's work, for whoever may read it. An entry is one column with the work first. Other homework has the problem beside the work, and folded above it on a phone. */
export function WorkView({ submissionId, work, solution, back, keep = "" }: Props) {
  const onTime = work.due !== null && work.submittedAt !== null && work.submittedAt < work.due;
  const when = work.submittedAt ? `Turned in ${shortClassTime(work.submittedAt)}${onTime ? ", on time" : ""}.` : "Not turned in yet. This is their draft so far.";
  // On time says enough. A quiz ends for everyone at once.
  const due = work.due && !onTime ? ` ${work.quiz ? "The quiz closed" : "It was due"} ${shortClassTime(work.due)}.` : "";
  const isEntry = work.kind === "ENTRY";
  const to = (neighbor: ReviewedWork["next"]) => neighbor && { href: `/homework/review/${encodeURIComponent(neighbor.submissionId)}${keep}`, name: neighbor.name };
  const others = (label: string) => <PreviousNext label={label} previous={to(work.previous)} next={to(work.next)} />;

  const asked = (
    <div className="grid min-w-0 content-start gap-6">
      <ProblemText>{work.prompt}</ProblemText>
      {work.appMap && <AppMap map={work.appMap} />}
      {solution && <SolutionBox solution={solution} language={work.code[0]?.language} />}
    </div>
  );
  const theirs = (
    <div className="grid min-w-0 content-start gap-6">
      <section aria-labelledby="work" className="grid gap-3">
        <h2 id="work" className="font-heading text-xl font-semibold">
          Their work
        </h2>
        {work.questions?.key && <p className="font-medium">{scoreInWords(scoreOf(work.questions.questions, work.questions.replies, work.questions.key))}</p>}
        <TheirWork submissionId={submissionId} work={work} />
      </section>
      {isEntry && <More text="What was asked">{asked}</More>}
      {work.share && <ShareFlag submissionId={submissionId} fellow={work.fellow} note={work.share.note} left={work.share.left} />}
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
  );

  return (
    // By submission, so a note that's half written stays with its own fellow and never shows on the next one.
    <div key={submissionId} data-folds-menu>
      <PageHeader back={back ?? undefined} title={work.fellow} description={`${work.title}. ${when}${work.optional ? " It's optional for them." : ""}${due}`} actions={<ProgressBadge progress={work.progress} />} />
      <div className={isEntry ? "grid max-w-3xl gap-6" : "grid gap-6"}>
        {others("Other fellows")}
        {isEntry ? (
          theirs
        ) : (
          <div className="grid gap-6 lg:grid-cols-[2fr_3fr] lg:gap-8">
            <FoldOnPhone text="The problem">{asked}</FoldOnPhone>
            {theirs}
          </div>
        )}
        {others("Other fellows, after the work")}
      </div>
    </div>
  );
}
