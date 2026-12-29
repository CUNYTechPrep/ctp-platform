"use client";

import { useEffect, useId, useRef, useState } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { AskFirst } from "@/components/ctp/ask-first";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { EnterNote, enterSends } from "@/components/homework/enter-sends";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DRAFTS, MAX_MESSAGE, MESSAGES_SENT, type Brainstorm, type Said } from "@/lib/brainstorm/shapes";
import { cn } from "@/lib/utils";

import { Drafts, type OnPage } from "./drafts";
import { askAi } from "./send";

const NO_ANSWER = {
  "no answer": "The AI didn't answer. Your message is still in the box, so try again in a moment.",
  out: "There are no answers left today for you or your team. They're back at midnight, New York time.",
  off: "The AI isn't there on this site.",
} as const;

/** One session: it starts empty, lives in this tab, and is gone with it. */
export function Session({ page }: { page: Brainstorm }) {
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(page.left);
  return <Round key={round} page={page} left={left} onLeft={setLeft} onStartOver={() => setRound(round + 1)} />;
}

function Round({ page, left, onLeft, onStartOver }: { page: Brainstorm; left: number | null; onLeft: (left: number | null) => void; onStartOver: () => void }) {
  const [id, note] = [useId(), useId()];
  const [messages, setMessages] = useState<Said[]>([]);
  const [drafts, setDrafts] = useState<OnPage[]>([]);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [says, setSays] = useState("");
  const [help, setHelp] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const loses = () => typed || text.trim() !== "" || drafts.some(({ used }) => !used);
  useAskBeforeLeaving(loses, "What you wrote here isn't saved anywhere. Leave anyway?");
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  const canAsk = left !== null && left > 0;
  async function submit() {
    if (busy || !canAsk || !text.trim()) return;
    const asked: Said = { fromAi: false, text: text.trim() };
    setBusy(true);
    setHelp(null);
    setSays("The AI is answering. That can take half a minute.");
    const answer = await askAi({ teamId: page.id, messages: [...messages, asked].slice(-MESSAGES_SENT), drafts: drafts.map(({ title }) => title) });
    setBusy(false);
    if (typeof answer === "string") return setSays(answer);
    if (answer.ai === "help") {
      setText("");
      setSays("");
      return setHelp(answer.help);
    }
    onLeft(answer.left);
    if (answer.ai !== "answered") return setSays(NO_ANSWER[answer.ai]);
    setText("");
    setMessages([...messages, asked, { fromAi: true, text: answer.say }]);
    // They may have changed the drafts while the AI was answering.
    setDrafts((now) => {
      const next = Math.max(0, ...now.map(({ id: one }) => one)) + 1;
      return [...now, ...answer.drafts.map((draft, at) => ({ ...draft, labels: [...new Set([...draft.labels, ...page.labels])], id: next + at, used: false }))].slice(0, MAX_DRAFTS);
    });
    setSays(answer.drafts.length === 0 ? "" : answer.drafts.length === 1 ? "There's a new draft under Drafts." : `There are ${answer.drafts.length} new drafts under Drafts.`);
  }
  return (
    <div className="grid min-w-0 items-start gap-8 xl:grid-cols-2">
      <AdvancementCard id="talk" title="Talk it through" wide>
        <div className="grid min-w-0 gap-4">
          {messages.length === 0 ? (
            <p className="text-muted-foreground">Say what you want to build next, or where you&apos;re stuck. The AI knows your North Star{page.hasIssues ? " and the titles of your issues" : ""}, and nothing of an earlier talk.</p>
          ) : (
            <ol ref={list} aria-label="Messages" tabIndex={0} className="grid max-h-[32rem] min-w-0 gap-3 overflow-y-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
              {messages.map(({ fromAi, text: said }, at) => (
                <li key={at} className={cn("grid min-w-0 gap-1 rounded-lg border border-border p-3", fromAi && "bg-muted")}>
                  <p className="text-sm font-semibold">{fromAi ? "AI" : "You"}</p>
                  <p className="break-words whitespace-pre-wrap">{said}</p>
                </li>
              ))}
            </ol>
          )}
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Label htmlFor={id}>Your message</Label>
            <Textarea id={id} rows={4} maxLength={MAX_MESSAGE} value={text} aria-describedby={note} readOnly={busy} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (enterSends(event)) { event.preventDefault(); void submit(); } }} />
            <p id={note} className="text-sm text-muted-foreground">Write about the project and not about people. The AI gets it without your name. <EnterNote id={`${note}-enter`} /></p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy || !canAsk || !text.trim()}>{busy ? "Sending…" : "Send"}</Button>
              {(messages.length > 0 || drafts.length > 0) && !busy && <AskFirst name="with an empty page" trigger={<Button type="button" variant="outline">Start over</Button>} title="Start over?" body="Your messages and drafts on this page go away. Nobody can get them back." doIt="Start over" doing="Starting over…" onYes={async () => { onStartOver(); return true; }} />}
              <p className="text-sm text-muted-foreground">{left === null ? "The AI isn't there on this site." : left === 0 ? "No answers left today." : `${left} ${left === 1 ? "answer" : "answers"} left today, for the whole team`}</p>
            </div>
            <p role="status" className="text-sm empty:hidden">{says}</p>
            {help && <p role="alert" className="rounded-lg border-2 border-primary p-4">{help}</p>}
          </form>
        </div>
      </AdvancementCard>
      <AdvancementCard id="drafts" title="Drafts" wide>
        <Drafts page={page} drafts={drafts} onChange={setDrafts} onTyped={setTyped} />
      </AdvancementCard>
    </div>
  );
}
