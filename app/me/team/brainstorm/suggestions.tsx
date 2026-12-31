"use client";

import { useId, useRef, useState } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SuggestionView } from "@/lib/brainstorm/board";

const KINDS: Record<SuggestionView["kind"], string> = { card: "New card", change: "Change", link: "Waits for", question: "Question" };

/** What the AI suggests. The board changes only when someone accepts one. A question that someone here is answering stays until they're done with it, also when a teammate was first. */
export function Suggestions({ id, of, titleOf, busy, onAccept, onSkip }: { /** Of its title. */ id: string; of: SuggestionView[]; titleOf: (card: string) => string | null; busy: boolean; onAccept: (one: SuggestionView, answer: string) => Promise<boolean>; onSkip: (one: SuggestionView) => void }) {
  const [typing, setTyping] = useState<SuggestionView[]>([]);
  useAskBeforeLeaving(() => typing.length > 0, "Your answer to the AI isn't sent yet. Leave anyway?");
  const gone = typing.filter((one) => !of.some((other) => other.id === one.id));
  if (of.length + gone.length === 0) return null;
  const onType = (one: SuggestionView, answer: string) => setTyping((now) => [...now.filter((other) => other.id !== one.id), ...(answer.trim() ? [one] : [])]);
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <h2 id={id} tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">What the AI suggests</h2>
      <p className="text-sm text-muted-foreground">Nothing changes until someone accepts it.</p>
      <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
        {[...of, ...gone].map((one) => <Suggestion key={one.id} one={one} gone={gone.includes(one)} about={one.kind === "question" && one.card ? titleOf(one.card) : null} busy={busy} onType={onType} onAccept={onAccept} onSkip={onSkip} />)}
      </ul>
    </section>
  );
}

function Suggestion({ one, gone, about, busy, onType, onAccept, onSkip }: { one: SuggestionView; /** A teammate answered or skipped it, and someone was typing here. */ gone: boolean; about: string | null; busy: boolean; onType: (one: SuggestionView, answer: string) => void; onAccept: (one: SuggestionView, answer: string) => Promise<boolean>; onSkip: (one: SuggestionView) => void }) {
  const id = useId();
  const [answer, setAnswer] = useState("");
  const latest = useRef("");
  const type = (words: string) => {
    latest.current = words;
    setAnswer(words);
    onType(one, words);
  };
  const asks = one.kind === "question";
  return (
    <li className="grid min-w-0 content-start gap-2 rounded-lg border border-border p-3">
      <p className="text-sm text-muted-foreground">{KINDS[one.kind]}{about && <> about {about}</>}</p>
      {!asks && <p className="font-medium wrap-anywhere">{one.text}</p>}
      {one.more && <p className="text-sm wrap-anywhere whitespace-pre-wrap">{one.more}</p>}
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !gone && (!asks || answer.trim())) void onAccept(one, answer.trim()).then((worked) => { if (worked && latest.current === answer) type(""); });
        }}
      >
        {asks && (
          <>
            <Label htmlFor={id} className="text-base wrap-anywhere">{one.text}</Label>
            <Input id={id} value={answer} maxLength={500} onChange={(event) => type(event.target.value)} />
            {gone && <p role="status" className="text-sm font-medium">A teammate answered or skipped this one. Copy what you need from here.</p>}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" aria-disabled={busy || gone || (asks && !answer.trim()) || undefined} className="aria-disabled:opacity-50">{asks ? "Answer" : "Accept"}<span className="sr-only"> {one.text}</span></Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { type(""); if (!gone) onSkip(one); }}>{gone ? "Put it away" : "Skip"}<span className="sr-only"> {one.text}</span></Button>
        </div>
      </form>
    </li>
  );
}
