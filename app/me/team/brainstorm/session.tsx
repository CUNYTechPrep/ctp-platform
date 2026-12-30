"use client";

import { useEffect, useId, useRef, useState } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { AskFirst } from "@/components/ctp/ask-first";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { EnterNote, enterSends } from "@/components/homework/enter-sends";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { onSignedOut } from "@/lib/auth/signed-out";
import { chatKey, chatKeeper, fitting, NO_CHAT, type Chat } from "@/lib/brainstorm/kept-chat";
import { MAX_DRAFTS, MAX_MESSAGE, MESSAGES_SENT, type Brainstorm, type Said } from "@/lib/brainstorm/shapes";
import { cn } from "@/lib/utils";

import { Drafts } from "./drafts";
import { askAi } from "./send";

const NO_ANSWER = {
  "no answer": "The AI didn't answer. Your message is still in the box, so try again in a moment.",
  out: "There are no answers left today for you or your team. They're back at midnight, New York time.",
  off: "The AI isn't there on this site.",
} as const;

/** Someone's own chat. It's in this tab and in their browser, and nowhere else. */
export function Session({ page, userId }: { page: Brainstorm; userId: string }) {
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(page.left);
  return <Round key={round} page={page} name={chatKey(userId, page.id)} left={left} onLeft={setLeft} onStartOver={() => setRound(round + 1)} />;
}

function Round({ page, name, left, onLeft, onStartOver }: { page: Brainstorm; /** Where the browser has it. */ name: string; left: number | null; onLeft: (left: number | null) => void; onStartOver: () => void }) {
  const [id, note] = [useId(), useId()];
  const [keeper] = useState(() => chatKeeper(name));
  /** Null until the browser was asked what it has. */
  const [chat, setChat] = useState<Chat | null>(null);
  const [kept, setKept] = useState(true);
  const [busy, setBusy] = useState(false);
  const [says, setSays] = useState("");
  const [help, setHelp] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  /** The chat just came from another tab. */
  const adopted = useRef(false);
  const { messages, cut, drafts, text, form } = chat ?? NO_CHAT;
  /** The chat as it is right now, for an answer that comes later than the page was drawn. */
  const latest = useRef(NO_CHAT);
  const take = (next: Chat) => {
    latest.current = next;
    setChat(next);
  };
  const put = (more: Partial<Chat>) => take({ ...latest.current, ...more });

  useEffect(() => {
    take(keeper.read());
    // Another tab went on with it or started over, or someone signed out, here or there. An answer that's on its way is dropped then. What's typed here and not sent stays, unless all of it is gone.
    const follow = (event: StorageEvent) => {
      if (event.key !== name) return;
      if (event.newValue === null) return onStartOver();
      const theirs = keeper.read();
      // It came from the browser, so it isn't written back. Two tabs would answer each other forever.
      adopted.current = true;
      const { text: mine, form: writing } = latest.current;
      // A draft that's gone over there is a new one here.
      const there = writing && (writing.id === "new" || theirs.drafts.some(({ id: one }) => one === writing.id));
      take({ ...theirs, text: mine, form: writing && !there ? { ...writing, id: "new" } : writing });
    };
    window.addEventListener("storage", follow);
    // Also when the browser didn't keep the chat, and so has nothing to delete that this tab would hear of.
    const stop = onSignedOut(onStartOver);
    return () => {
      window.removeEventListener("storage", follow);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each round, which has one name
  }, [keeper, name]);
  useEffect(() => {
    if (chat && !adopted.current) setKept(keeper.keep(chat));
    adopted.current = false;
  }, [keeper, chat]);
  useAskBeforeLeaving(() => !kept && (form !== null || text.trim() !== "" || drafts.some(({ used }) => !used)), "Your browser doesn't keep what you wrote here. Leave anyway?");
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
    const answer = await askAi({ teamId: page.id, messages: [...messages, asked].slice(-MESSAGES_SENT), drafts: drafts.slice(-MAX_DRAFTS).map(({ title }) => title) });
    setBusy(false);
    if (typeof answer === "string") return setSays(answer);
    if (answer.ai === "help") {
      put({ text: "" });
      setSays("");
      return setHelp(answer.help);
    }
    onLeft(answer.left);
    if (answer.ai !== "answered") return setSays(NO_ANSWER[answer.ai]);
    // They may have changed the drafts while the AI was answering, or talked on in another tab.
    const now = latest.current;
    if (JSON.stringify(now.messages) !== JSON.stringify(messages)) return setSays("This chat went on in another tab, so the answer to this message isn't here. Your message is still in the box.");
    const said = [...now.messages, asked, { fromAi: true, text: answer.say }];
    const newest = fitting(said);
    const next = Math.max(0, ...now.drafts.map(({ id: one }) => one)) + 1;
    const added = Math.max(0, Math.min(answer.drafts.length, MAX_DRAFTS - now.drafts.length));
    const more = answer.drafts.slice(0, added).map((draft, at) => ({ ...draft, labels: [...new Set([...draft.labels, ...page.labels])], id: next + at, used: false }));
    put({ text: "", messages: newest, cut: now.cut || newest.length < said.length, drafts: [...now.drafts, ...more] });
    setSays(
      [
        added === 1 ? "There's a new draft under Drafts." : added > 1 ? `There are ${added} new drafts under Drafts.` : "",
        answer.leftOut > 0 ? "The AI wrote a draft like one you have, or like an open issue, so it isn't added. To change a draft, press Change on it." : "",
        added < answer.drafts.length ? `You can have ${MAX_DRAFTS} drafts here. Remove one to make room, and ask again.` : "",
      ].filter(Boolean).join(" "),
    );
  }
  return (
    <div className="grid min-w-0 items-start gap-8 xl:grid-cols-2">
      <AdvancementCard id="talk" title="Talk it through" wide>
        <div className="grid min-w-0 gap-4">
          {messages.length === 0 ? (
            <p className="text-muted-foreground">Say what you want to build next, or where you&apos;re stuck. The AI knows your North Star{page.hasIssues ? " and the titles of your issues" : ""}. {kept ? "Your chat is still here when you come back." : "Your browser doesn't keep this chat, so it's gone when you leave."}</p>
          ) : (
            (cut || !kept) && <p className="text-sm text-muted-foreground">{!kept ? "Your browser doesn't keep this chat, so it's gone when you leave." : "The oldest messages are gone, to make room for new ones."}</p>
          )}
          {/* It's there before the first answer, so a screen reader reads each new one. An old chat isn't read out as if it were new. */}
          {chat && (
            <div ref={list} role="log" aria-label="Messages" tabIndex={messages.length > 0 ? 0 : undefined} className="max-h-[32rem] min-w-0 overflow-y-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
              <ol className="grid min-w-0 gap-3">
                {messages.map(({ fromAi, text: said }, at) => (
                  <li key={at} className={cn("grid min-w-0 gap-1 rounded-lg border border-border p-3", fromAi && "bg-muted")}>
                    <p className="text-sm font-semibold">{fromAi ? "AI" : "You"}</p>
                    <p className="break-words whitespace-pre-wrap">{said}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Label htmlFor={id}>Your message</Label>
            <Textarea id={id} rows={4} maxLength={MAX_MESSAGE} value={text} aria-describedby={note} readOnly={busy || !chat} onChange={(event) => put({ text: event.target.value })} onKeyDown={(event) => { if (enterSends(event)) { event.preventDefault(); void submit(); } }} />
            <p id={note} className="text-sm text-muted-foreground">Write about the project and not about people. The AI gets it without your name. <EnterNote id={`${note}-enter`} /></p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!canAsk} aria-disabled={busy || !text.trim() || undefined} className="aria-disabled:opacity-50">{busy ? "Sending…" : "Send"}</Button>
              {(messages.length > 0 || drafts.length > 0 || form !== null) && !busy && <AskFirst name="with an empty page" trigger={<Button type="button" variant="outline">Start over</Button>} title="Start over?" body="Your messages and drafts go away, also from this browser. Nobody can get them back." doIt="Start over" doing="Starting over…" onYes={async () => { keeper.keep(NO_CHAT); onStartOver(); return true; }} />}
              <p className="text-sm text-muted-foreground">{left === null ? "The AI isn't there on this site." : left === 0 ? "No answers left today." : `${left} ${left === 1 ? "answer" : "answers"} left today, for the whole team`}</p>
            </div>
            <p role="status" className="text-sm empty:sr-only">{says}</p>
            {help && <p role="alert" className="rounded-lg border-2 border-primary p-4">{help}</p>}
          </form>
        </div>
      </AdvancementCard>
      <AdvancementCard id="drafts" title="Drafts" wide>
        <Drafts page={page} drafts={drafts} form={form} onChange={(change) => put({ drafts: change(latest.current.drafts) })} onForm={(now) => put({ form: now })} />
      </AdvancementCard>
    </div>
  );
}
