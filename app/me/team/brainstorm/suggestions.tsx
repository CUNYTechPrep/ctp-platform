"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SuggestionView } from "@/lib/brainstorm/board";

const KINDS: Record<SuggestionView["kind"], string> = { card: "New card", change: "Change", link: "Waits for", question: "Question" };

/** What the AI suggests. The board changes only when someone accepts one. */
export function Suggestions({ of, titleOf, busy, onAccept, onSkip }: { of: SuggestionView[]; titleOf: (card: string) => string | null; busy: boolean; onAccept: (one: SuggestionView, answer: string) => Promise<boolean>; onSkip: (one: SuggestionView) => void }) {
  return (
    <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
      {of.map((one) => <Suggestion key={one.id} one={one} about={one.kind === "question" && one.card ? titleOf(one.card) : null} busy={busy} onAccept={onAccept} onSkip={onSkip} />)}
    </ul>
  );
}

function Suggestion({ one, about, busy, onAccept, onSkip }: { one: SuggestionView; about: string | null; busy: boolean; onAccept: (one: SuggestionView, answer: string) => Promise<boolean>; onSkip: (one: SuggestionView) => void }) {
  const id = useId();
  const [answer, setAnswer] = useState("");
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
          if (!busy && (!asks || answer.trim())) void onAccept(one, answer.trim()).then((worked) => { if (worked) setAnswer(""); });
        }}
      >
        {asks && (
          <>
            <Label htmlFor={id} className="text-base wrap-anywhere">{one.text}</Label>
            <Input id={id} value={answer} maxLength={500} onChange={(event) => setAnswer(event.target.value)} />
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" aria-disabled={busy || (asks && !answer.trim()) || undefined} className="aria-disabled:opacity-50">{asks ? "Answer" : "Accept"}<span className="sr-only"> {one.text}</span></Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onSkip(one)}>Skip<span className="sr-only"> {one.text}</span></Button>
        </div>
      </form>
    </li>
  );
}
