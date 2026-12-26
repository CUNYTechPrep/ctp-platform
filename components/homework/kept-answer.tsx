"use client";

import { useEffect, useState } from "react";

import { Answer, type AnswerProps } from "@/components/homework/answer";
import { DesignAnswerView } from "@/components/homework/design-answers";
import { ClaimList } from "@/components/homework/entry-box";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { newSaveName, type DraftPatch } from "@/lib/homework/draft-saver";
import { buildsOn, dropOldWork, partFor, readWork, wasSaved, workKey, type KeptWork } from "@/lib/homework/kept-work";
import { formatClassTime } from "@/lib/homework/weeks";

export type KeptAnswerProps = AnswerProps & { /** The name of the last save on the platform. */ saveId: string | null };

/** "put-back" is in the boxes and saving. "choose" waits for them, because the work changed somewhere else too. "too-late" can only be read. */
type Found = { work: KeptWork; is: "put-back" | "choose" | "too-late" };

const kindOf = ({ code, drawing, entry }: AnswerProps) => (code ? "code" : drawing ? "drawing" : entry ? "entry" : "text");

function look(props: KeptAnswerProps): Found | null {
  if (props.mode === "look" || props.turnIn.tick) return null;
  try {
    dropOldWork(localStorage, new Date());
    const kept = readWork(localStorage.getItem(workKey(props.userId, props.itemId)));
    if (kept && wasSaved(kept, props.saveId)) {
      localStorage.removeItem(workKey(props.userId, props.itemId));
      return null;
    }
    const patch = kept && partFor(kept.patch, kindOf(props));
    if (!patch) return null;
    const work = { ...kept, patch };
    return { work, is: props.mode === "closed" ? "too-late" : buildsOn(work, props) ? "put-back" : "choose" };
  } catch {
    // The browser doesn't let us look.
    return null;
  }
}

function withWork(props: AnswerProps, { language, code, body, claims, answers }: DraftPatch): AnswerProps {
  return {
    ...props,
    body: body ?? props.body,
    code: props.code && { ...props.code, language: language ?? props.code.language, drafts: { ...props.code.drafts, ...code } },
    drawing: props.drawing && { ...props.drawing, answers: answers ?? props.drawing.answers },
    entry: props.entry && { ...props.entry, claims: claims ?? props.entry.claims },
  };
}

/** One of the two, to read. */
function ToRead({ title, open = false, answer: { code, drawing, entry, body } }: { title: string; open?: boolean; answer: AnswerProps }) {
  return (
    <details className="rounded-lg border border-border bg-card p-4" open={open}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-3">
        {code ? (
          <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-3 text-sm" tabIndex={0} aria-label={title}>
            {code.drafts[code.language]}
          </pre>
        ) : drawing ? (
          <DesignAnswerView answers={drawing.answers} />
        ) : entry ? (
          <ClaimList claims={entry.claims} />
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

  function forget() {
    try {
      localStorage.removeItem(workKey(props.userId, props.itemId));
    } catch {
      // It wouldn't be there either, then.
    }
    setFound(null);
  }

  if (!found) return <Answer {...props} />;
  const { work, is } = found;
  const when = formatClassTime(new Date(work.at));

  if (is === "put-back")
    return (
      <div className="grid gap-4">
        <p role="status" className="text-sm text-muted-foreground">
          Your work from {when} hadn&apos;t been saved, so we put it back from this browser.
        </p>
        {/* Once it's turned in for good, the page shows what the platform has. */}
        <Answer key="put-back" {...(props.mode === "work" ? withWork(props, work.patch) : props)} restored={work} />
      </div>
    );

  if (is === "too-late")
    return (
      <div className="grid gap-6">
        <Alert>
          <AlertTitle>Some of your work wasn&apos;t saved</AlertTitle>
          <AlertDescription className="grid gap-3">
            <p>This browser has work from {when} that didn&apos;t get saved before this closed. It can&apos;t be turned in now. If it matters, copy it and show your TA.</p>
            <ToRead title="What's in this browser" answer={withWork(props, work.patch)} />
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={forget}>
              Delete it from this browser
            </Button>
          </AlertDescription>
        </Alert>
        <Answer {...props} />
      </div>
    );

  return (
    <div className="grid gap-6">
      <Alert>
        <AlertTitle>Which one do you want to keep?</AlertTitle>
        <AlertDescription className="grid gap-3">
          <p>This browser has work from {when} that wasn&apos;t saved. You also changed it somewhere else, maybe in another tab or on another computer. The one you don&apos;t pick is deleted, so copy anything you need from it first.</p>
          <ToRead title="What's in this browser" open answer={withWork(props, work.patch)} />
          <ToRead title="What's saved on CTP" open answer={props} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => setFound({ is: "put-back", work: { ...work, expectedUpdatedAt: props.updatedAt, name: newSaveName(), tries: 0, sent: false } })}>
              Keep the one in this browser
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={forget}>
              Keep the one on CTP
            </Button>
          </div>
        </AlertDescription>
      </Alert>
      {props.beside}
    </div>
  );
}
