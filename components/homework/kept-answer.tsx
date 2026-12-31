"use client";

import { useEffect, useState } from "react";

import { Answer, type AnswerProps } from "@/components/homework/answer";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { ClaimList } from "@/components/homework/entry-box";
import { QuestionSet } from "@/components/homework/question-set";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { newSaveName, type DraftPatch } from "@/lib/homework/draft-saver";
import { dropOldSessions } from "@/lib/homework/kept-sessions";
import { buildsOn, copiesOf, dropCopy, dropOldWork, partFor, wasSaved, type Copy } from "@/lib/homework/kept-work";
import { formatClassTime } from "@/lib/homework/weeks";
import { RUNNER_LANGUAGE_LABELS, RUNNER_LANGUAGES, type RunnerLanguage } from "@/lib/runner/protocol";

export type KeptAnswerProps = AnswerProps & { /** The name of the last save on the platform. */ saveId: string | null };

/** "put-back" is in the boxes and saving. "choose" waits for them, because the work changed somewhere else too. "too-late" can only be read. There can be a copy from more than one tab, the newest first. */
type Found = { is: "put-back"; copy: Copy } | { is: "choose" | "too-late"; copies: Copy[] };

const kindOf = ({ code, drawing, entry, questions }: AnswerProps) => (questions ? "questions" : code ? "code" : drawing ? "drawing" : entry ? "entry" : "text");

/** A newer version of the problem can have one language less. Their code in it is kept, and the box stays in one it has. */
function inItsLanguages({ language, ...patch }: DraftPatch, code: AnswerProps["code"]): DraftPatch {
  return language && (code?.languages ?? RUNNER_LANGUAGES).includes(language) ? { language, ...patch } : patch;
}

function look(props: KeptAnswerProps): Found | null {
  if (props.mode === "look" || props.turnIn.tick) return null;
  try {
    dropOldWork(localStorage, new Date());
    dropOldSessions(localStorage, new Date());
    const copies = copiesOf(localStorage, props.userId, props.itemId).flatMap((copy) => {
      if (wasSaved(copy.work, props.saveId)) {
        dropCopy(localStorage, copy);
        return [];
      }
      const patch = partFor(inItsLanguages(copy.work.patch, props.code), kindOf(props));
      return patch ? [{ ...copy, work: { ...copy.work, patch } }] : [];
    });
    const [copy] = copies;
    if (!copy) return null;
    if (props.mode === "closed") return { is: "too-late", copies };
    return copies.length === 1 && buildsOn(copy.work, props) ? { is: "put-back", copy } : { is: "choose", copies };
  } catch {
    // The browser doesn't let us look.
    return null;
  }
}

function withWork(props: AnswerProps, { language, code, body, claims, answers, replies }: DraftPatch): AnswerProps {
  return {
    ...props,
    body: body ?? props.body,
    questions: props.questions && { ...props.questions, replies: { ...props.questions.replies, ...replies } },
    code: props.code && { ...props.code, language: language ?? props.code.language, drafts: { ...props.code.drafts, ...code } },
    drawing: props.drawing && { ...props.drawing, answers: answers ?? props.drawing.answers },
    entry: props.entry && { ...props.entry, claims: claims ?? props.entry.claims },
  };
}

/** One of them, to read. `languages` are the ones that any of them has code in. */
function ToRead({ title, open = false, languages, answer: { code, drawing, entry, body, questions } }: { title: string; open?: boolean; languages: RunnerLanguage[]; answer: AnswerProps }) {
  return (
    <details className="rounded-lg border border-border bg-card p-4" open={open}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-3">
        {questions ? (
          <QuestionSet questions={questions.questions} replies={questions.replies} answerKey={null} readOnly />
        ) : code ? (
          <div className="grid gap-3">
            {languages.map((language) => (
              <div key={language} className="grid min-w-0 gap-1">
                {languages.length > 1 && <p className="text-sm font-medium">{RUNNER_LANGUAGE_LABELS[language]}</p>}
                <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-3 text-sm" tabIndex={0} aria-label={languages.length > 1 ? `${title}, ${RUNNER_LANGUAGE_LABELS[language]}` : title}>
                  {code.drafts[language]}
                </pre>
              </div>
            ))}
          </div>
        ) : drawing ? (
          <DesignAnswerView answers={drawing.answers} />
        ) : entry ? (
          <ClaimList claims={entry.claims} by="you" />
        ) : (
          <p className="whitespace-pre-wrap break-words">{body || "Nothing written yet."}</p>
        )}
      </div>
    </details>
  );
}

/** The answer, with work that this browser kept because it couldn't be saved. */
export function KeptAnswer({ saveId, ...props }: KeptAnswerProps) {
  const [found, setFound] = useState<Found | null>(null);
  // Only as the page opens. After that, what's kept is what this page is still saving.
  const [first] = useState({ saveId, ...props });
  useEffect(() => setFound(look(first)), [first]);

  function forget(copies: Copy[]) {
    try {
      for (const copy of copies) dropCopy(localStorage, copy);
    } catch {
      // It wouldn't be there either, then.
    }
  }

  if (!found) return <Answer {...props} />;
  const from = (at: string) => formatClassTime(new Date(at));

  if (found.is === "put-back")
    return (
      <div className="grid gap-4">
        {props.heading}
        <p role="status" className="text-sm text-muted-foreground">
          Your work from {from(found.copy.work.at)} hadn&apos;t been saved, so we put it back from this browser.
        </p>
        {/* Once it's turned in for good, the page shows what the platform has. */}
        <Answer key="put-back" {...(props.mode === "work" ? withWork(props, found.copy.work.patch) : props)} heading={undefined} restored={found.copy} />
      </div>
    );

  const { copies } = found;
  const [newest] = copies;
  const several = copies.length > 1;
  const answers = copies.map(({ work }) => withWork(props, work.patch));
  const languages = RUNNER_LANGUAGES.filter((language) => [props, ...answers].some(({ code }) => code?.language === language) || copies.some(({ work }) => work.patch.code?.[language] !== undefined));

  if (found.is === "too-late")
    return (
      <div className="grid gap-6">
        {props.heading}
        <Alert>
          <AlertTitle>Some of your work wasn&apos;t saved</AlertTitle>
          <AlertDescription className="grid gap-3">
            <p>This browser has work from {from(newest!.work.at)} that didn&apos;t get saved before this closed. It can&apos;t be turned in now. If it matters, copy it and show your TA.</p>
            {copies.map(({ key, work }, index) => (
              <ToRead key={key} title={several ? `Copy ${index + 1} in this browser, from ${from(work.at)}` : "What's in this browser"} languages={languages} answer={answers[index]!} />
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                forget(copies);
                setFound(null);
              }}
            >
              {several ? "Delete them from this browser" : "Delete it from this browser"}
            </Button>
          </AlertDescription>
        </Alert>
        <Answer {...props} heading={undefined} />
      </div>
    );

  /** It builds on what's on CTP now, because they've seen both. */
  function keep(copy: Copy) {
    forget(copies.filter((other) => other !== copy));
    setFound({ is: "put-back", copy: { ...copy, work: { ...copy.work, expectedUpdatedAt: props.updatedAt, name: newSaveName(), tries: 0, sent: false } } });
  }

  return (
    <div className="grid gap-6">
      {props.heading}
      <Alert>
        <AlertTitle>Which one do you want to keep?</AlertTitle>
        <AlertDescription className="grid gap-3">
          <p>
            {several ? `This browser has ${copies.length} copies of your work that weren't saved, maybe from two tabs.` : "This browser has work that wasn't saved, and you also changed it somewhere else, maybe in another tab or on another computer."} What you don&apos;t pick is deleted, so copy anything you need from it first.
          </p>
          {copies.map(({ key, work }, index) => (
            <ToRead key={key} title={`${several ? `Copy ${index + 1} in this browser` : "What's in this browser"}, from ${from(work.at)}`} open languages={languages} answer={answers[index]!} />
          ))}
          <ToRead title={`What's saved on CTP${props.updatedAt ? `, from ${from(props.updatedAt)}` : ""}`} open languages={languages} answer={props} />
          <div className="flex flex-wrap gap-2">
            {copies.map((copy, index) => (
              <Button key={copy.key} type="button" size="sm" onClick={() => keep(copy)}>
                {several ? `Keep copy ${index + 1}` : "Keep the one in this browser"}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                forget(copies);
                setFound(null);
              }}
            >
              Keep the one on CTP
            </Button>
          </div>
        </AlertDescription>
      </Alert>
      {props.beside}
    </div>
  );
}
