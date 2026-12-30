"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { CodeRunner } from "@/components/homework/code-runner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VISIBILITY_SHORT } from "@/lib/profiles/visibility";
import type { Runner } from "@/lib/runner/client";
import { PRACTICE, practiceReply } from "@/lib/tours/practice";
import type { PlatformPage } from "@/lib/tours/steps";

import { Done, Pick, PlainLink, Stop, Wrong, type StopsProps } from "./parts";

/** Written answers, in the browser. What someone types here goes nowhere. */
function PracticeInterviewer({ onAsked }: { onAsked: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [lines, setLines] = useState<{ asked: string; said: string }[]>([]);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        const asked = text.trim();
        if (!asked) return;
        setLines((all) => [...all, { asked, said: practiceReply(asked) }]);
        setText("");
        onAsked();
      }}
    >
      <div role="log" aria-label="Practice interviewer" className="grid gap-3">
        {lines.map(({ asked, said }, index) => (
          // Lines are only ever added at the end.
          <div key={index} className="grid gap-2">
            <p className="wrap-anywhere ml-auto max-w-[min(85%,65ch)] rounded-lg bg-primary p-3 text-primary-foreground">
              <span className="sr-only">You asked: </span>
              {asked}
            </p>
            <p className="mr-auto max-w-[min(85%,65ch)] rounded-lg bg-accent p-3 text-accent-foreground">
              <span className="sr-only">Interviewer: </span>
              {said}
            </p>
          </div>
        ))}
      </div>
      <Label htmlFor={id}>Ask the interviewer something</Label>
      <Textarea id={id} value={text} maxLength={500} rows={2} onChange={(event) => setText(event.target.value)} />
      <Button type="submit" variant="outline" className="w-fit" aria-disabled={text.trim() === ""}>
        Ask
      </Button>
    </form>
  );
}

/** The profile, the syllabus, a practice problem and the advancement page. */
export function PlatformStops({ page, looking, busy, over, wrongAt, did, makeRunner }: StopsProps<PlatformPage> & { /** Stories pass a made-up one. */ makeRunner?: () => Runner }) {
  const [hint, setHint] = useState(false);
  const opened = useRef<HTMLParagraphElement>(null);
  // Its button is gone, so the keyboard goes to the hint. Not when it was open from the start.
  useEffect(() => {
    if (hint && document.activeElement === document.body) opened.current?.focus();
  }, [hint]);
  const { profile, classOf, levels } = page;
  return (
    <>
      <Stop title="Your profile" done={over("profile")}>
        <p>It&apos;s how other fellows recognize you. Add a picture if you like, and choose who can see the page.</p>
        <ul className="list-disc pl-5">
          <li>{looking ? "Here a fellow sees whether they have a picture." : profile.picture ? "You have a picture." : "You have no picture yet."}</li>
          <li>{looking ? "And who can see their profile." : `Right now ${VISIBILITY_SHORT[profile.visibility]} can see it.`}</li>
        </ul>
        <PlainLink href="/me/profile">Open your profile</PlainLink>
        {over("profile") ? (
          <Done>You said it&apos;s the way you want it. You can change it any time.</Done>
        ) : (
          <Button variant="outline" className="w-fit" aria-disabled={looking || busy} onClick={() => did("profile")}>
            {profile.picture || looking ? "It's how I want it" : "It's how I want it, without a picture"}
          </Button>
        )}
        <Wrong>{wrongAt("profile")}</Wrong>
      </Stop>

      {page.steps.includes("syllabus") && (
        <Stop title="The syllabus" done={over("syllabus")}>
          <p>Every class is on it: what we&apos;ll do, when it is and what&apos;s due. The homework of a week is due when your next class starts.</p>
          <PlainLink href="/class-docs">Open the syllabus</PlainLink>
          {over("syllabus") ? (
            <Done>You found it.</Done>
          ) : classOf ? (
            <Pick asks={`When is your Week ${classOf.week} class? That's when the homework of Week ${classOf.week - 1} is due.`} choices={classOf.choices} busy={looking || busy} wrong={wrongAt("syllabus")} onPick={(answer) => did("syllabus", answer)} />
          ) : (
            <>
              <Button variant="outline" className="w-fit" aria-disabled={looking || busy} onClick={() => did("syllabus")}>
                I read this week
              </Button>
              <Wrong>{wrongAt("syllabus")}</Wrong>
            </>
          )}
        </Stop>
      )}

      <Stop title="A practice problem" done={over("tests", "hint", "question")}>
        <p>The interview problems look like this one. It doesn&apos;t have to be right. Run the tests, open the hint, and ask the interviewer something. What you type here isn&apos;t saved, and nobody reads it.</p>
        <h3 className="font-medium">{PRACTICE.title}</h3>
        <p>{PRACTICE.text}</p>
        <CodeRunner initialDrafts={PRACTICE.starters} tests={PRACTICE.tests} makeRunner={makeRunner} onTests={(run) => run && did("tests")} />
        {over("tests") && <Done>You ran the tests.</Done>}
        {hint || over("hint") ? (
          <p role="status" ref={opened} tabIndex={-1} className="scroll-mt-20">
            <span className="font-medium">Hint:</span> {PRACTICE.hint}
          </p>
        ) : (
          <Button
            variant="outline"
            className="w-fit"
            onClick={() => {
              setHint(true);
              did("hint");
            }}
          >
            Give me a hint
          </Button>
        )}
        {wrongAt("hint") && (
          <Button variant="outline" className="w-fit" aria-disabled={busy} onClick={() => did("hint")}>
            Save that I opened it
          </Button>
        )}
        <h3 className="font-medium">The interviewer</h3>
        <p>In your homework an AI plays the interviewer. Here the answers are written ahead, so ask as many as you like.</p>
        <PracticeInterviewer onAsked={() => did("question")} />
        <Wrong>{wrongAt("tests", "hint", "question")}</Wrong>
      </Stop>

      {page.steps.includes("level") && (
        <Stop title="Your advancement" done={over("level")}>
          <p>There are four levels, FE1 to FE4, and everyone starts at FE1. The page says which one you have, and what the next one asks for.</p>
          <PlainLink href="/me/advancement">Open your advancement</PlainLink>
          {over("level") ? <Done>You found it.</Done> : <Pick asks="What does your next level ask for in Agents?" choices={levels} busy={looking || busy} wrong={wrongAt("level")} onPick={(answer) => did("level", answer)} />}
        </Stop>
      )}
    </>
  );
}
