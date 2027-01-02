
import Link from "next/link";

import { More } from "@/components/advancement/card";
import { VersionBefore } from "@/components/advancement/changed-claim";
import { FeedbackToRead } from "@/components/advancement/evidence";
import { GiveFeedback } from "@/components/advancement/give-feedback";
import { eachPart, PartAtEveryLevel } from "@/components/advancement/rubric";
import { FoldOnPhone } from "@/components/ctp/fold-on-phone";
import { PageHeader } from "@/components/ctp/page-header";
import { PreviousNext } from "@/components/ctp/previous-next";
import { AppMap } from "@/components/homework/app-map";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { ClaimLink, ClaimList, ClaimToRead, EntryList } from "@/components/homework/entry-box";
import { InlineCode } from "@/components/homework/inline-code";
import { ProblemText } from "@/components/homework/problem-text";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { QuestionSet } from "@/components/homework/question-set";
import { ReadCode } from "@/components/homework/read-code";
import { ShareFlag } from "@/components/homework/share-flag";
import { SolutionBox } from "@/components/homework/solution-box";
import { PitchText } from "@/components/pitches/pitch-text";
import { goesFor, levelLabel } from "@/lib/badges/badges";
import { answeredVersion } from "@/lib/badges/claim-history";
import { changeInWords } from "@/lib/badges/new-words";
import { DIMENSIONS, type Dimension } from "@/lib/homework/entry";
import type { Solution } from "@/lib/homework/problem-files";
import { scoreInWords, scoreOf } from "@/lib/homework/questions";
import type { ReviewedWork } from "@/lib/homework/review";
import { longDay, shortClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

const NAMES = Object.fromEntries(DIMENSIONS.map(({ id, name }) => [id, name])) as Record<Dimension, string>;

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

function TheirWork({ work }: Pick<Props, "work">) {
  const { kind, questions } = work;
  if (questions) return <QuestionSet questions={questions.questions} replies={questions.replies} answerKey={questions.key} readOnly headings="h3" />;
  if (kind === "CODE") return <ReadCode drafts={work.code} />;
  if (work.drawn) return <DesignAnswerView answers={work.answers} />;
  if (kind === "TOUR") return <p>{work.submittedAt ? "They did every stop of the tour." : "They haven't done every stop yet."} Nothing they typed on it is saved.</p>;
  if (kind === "PITCH") return <PitchedWork work={work} />;
  if (kind === "TICK") return <p>Nothing to read. They tick this one off.</p>;
  if (kind === "REPO") return <ClaimLink link={work.body} />;
  return <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-4">{work.body || "Nothing written yet."}</p>;
}

const levelsFor = ({ feedback, ladder }: ReviewedWork) => (feedback && ladder ? eachPart((part) => <PartAtEveryLevel part={part} />) : undefined);

function CountsFor({ work: { fellow, level } }: { work: ReviewedWork }) {
  return level && <p>{fellow} is at {levelLabel(level)}, so what you accept counts for {levelLabel(goesFor(level))}. Only you, their instructors and the CTP staff see their level here.</p>;
}

/** The buttons under one part, or a box for the next answer when it changed. */
function answerTo(submissionId: string, work: ReviewedWork, id: Dimension) {
  const { fellow, claims, week, checks, level } = work;
  // From an earlier semester: only to read.
  if (level === null) return <FeedbackToRead key={id} feedback={work.feedback![id].feedback} by="They read" />;
  const before = <VersionBefore claims={claims} part={id} by={fellow} version={answeredVersion(work.rounds?.[id] ?? [], work.submittedAt?.toISOString() ?? null)} />;
  return <GiveFeedback key={id} fromHomework submissionId={submissionId} who={fellow} goesFor={goesFor(level)} check={checks[id]} part={id} about={`${NAMES[id]}, Week ${week}`} empty={claims[id].text.trim() === ""} before={before} state={work.feedback![id]} />;
}

const CARD = "rounded-lg border border-border bg-card p-4";

/** A weekly entry. Each part that changed after its last answer comes first, in a card of its own. The list under it stays where it is when the
 * last of those is answered, so a note that someone has started on another part isn't lost. */
function TheirEntry({ submissionId, work, changed }: { submissionId: string; work: ReviewedWork; changed: Dimension[] }) {
  const { claims, fellow, feedback, own } = work;
  const asks = levelsFor(work);
  const again = changed.length > 0;
  return (
    <>
      {again && <CountsFor work={work} />}
      {changed.map((id) => {
        const last = work.rounds?.[id].at(-1);
        return (
          <section key={id} aria-labelledby={`changed-${id}`} className="grid gap-3 rounded-lg border border-border bg-card p-4">
            <div>
              <h2 id={`changed-${id}`} className="font-heading text-xl font-semibold">
                {NAMES[id]} changed after the {work.feedback![id].feedback?.notYet ? "note" : "feedback"}
              </h2>
              {last && <p className="text-sm text-muted-foreground">{changeInWords(last, claims[id], longDay)}</p>}
            </div>
            {asks?.[id]}
            <ClaimToRead claims={claims} dimension={id} by={fellow} before={last?.claim} />
            {answerTo(submissionId, work, id)}
          </section>
        );
      })}
      <section aria-labelledby="work" className={cn("grid gap-3", again && CARD)}>
        <h2 id="work" className="font-heading text-xl font-semibold">
          {again ? "The rest of the entry" : "Their work"}
        </h2>
        <div className={cn("grid gap-3", !again && CARD)}>
          {!again && feedback && <CountsFor work={work} />}
          <ClaimList claims={claims} by={own ? "you" : fellow} asks={asks} without={changed} feedback={feedback ? Object.fromEntries(DIMENSIONS.map(({ id }) => [id, answerTo(submissionId, work, id)])) : undefined} />
        </div>
      </section>
    </>
  );
}

/** One fellow's work, for whoever may read it. An entry is one column with the work first. Other homework has the problem beside the work, and folded above it on a phone. */
export function WorkView({ submissionId, work, solution, back, keep = "" }: Props) {
  const onTime = work.due !== null && work.submittedAt !== null && work.submittedAt < work.due;
  const when = work.submittedAt ? `Turned in ${shortClassTime(work.submittedAt)}${onTime ? ", on time" : ""}.` : "Not turned in yet. This is their draft so far.";
  // On time says enough. A quiz ends for everyone at once.
  const due = work.due && !onTime ? ` ${work.quiz ? "The quiz closed" : "It was due"} ${shortClassTime(work.due)}.` : "";
  const isEntry = work.kind === "ENTRY";
  const changed = DIMENSIONS.flatMap(({ id }) => (work.feedback?.[id].feedback?.changed ? [id] : []));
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
      {isEntry ? (
        <TheirEntry submissionId={submissionId} work={work} changed={changed} />
      ) : (
        <section aria-labelledby="work" className="grid gap-3">
          <h2 id="work" className="font-heading text-xl font-semibold">
            Their work
          </h2>
          {work.questions?.key && <p className="font-medium">{scoreInWords(scoreOf(work.questions.questions, work.questions.replies, work.questions.key))}</p>}
          <TheirWork work={work} />
        </section>
      )}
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
