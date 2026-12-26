"use client";

import { ArrowUp, Download, LifeBuoy, MessagesSquare, Send } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { WHY_NO_HINT } from "@/components/homework/hint-panel";
import { InlineCode } from "@/components/homework/inline-code";
import type { Talk } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chatFile, whoSaid } from "@/lib/homework/chat-file";
import { FEEDBACK_NOTE, isTheirs, MAX_MESSAGE_CHARS, type ChatLine, type Interview } from "@/lib/homework/interview-state";
import { cn } from "@/lib/utils";

const OUT: Record<NonNullable<Interview["out"]>, string> = {
  off: "The interviewer is out right now. The buttons still work, and here's what people usually ask.",
  "problem-limit": "That's all the messages for this problem. The buttons still work, and here's what people usually ask.",
  "day-limit": "That's all the messages for today. They come back tomorrow, when you reload the page. The buttons still work, and here's what people usually ask.",
};

const WHY_NOT_DONE: Record<NonNullable<Interview["done"]>, string> = {
  empty: "“I'm done” opens once you've written something.",
  finished: "That's all the feedback for this problem. Turn it in when you're ready.",
};

/** What a control beside the message box can read and change. */
export type MessageBox = { text: string; setText: (text: string) => void; disabled: boolean };

const FEEDBACK_POINT = /^(Keep|Look again at|Next time): “/;

/** Each part is a heading or a point on its own line, and what's said about it under that. */
function Feedback({ text }: { text: string }) {
  return (
    <div className="mr-auto grid w-full gap-4 rounded-lg border-2 border-primary p-4">
      {text.split("\n\n").map((part) => {
        const [title, ...rest] = part.split("\n");
        return (
          <section key={title} aria-label={title} className="grid gap-2">
            <h3 className="font-semibold">{title}</h3>
            {rest.map((line, index) => (
              <p key={index} className={cn("break-words", FEEDBACK_POINT.test(line) && "text-sm font-semibold")}>
                <InlineCode>{line}</InlineCode>
              </p>
            ))}
          </section>
        );
      })}
      <p className="border-t border-border pt-3 text-sm text-muted-foreground">{FEEDBACK_NOTE}</p>
    </div>
  );
}

function Line({ line }: { line: ChatLine }) {
  const theirs = isTheirs(line.kind);
  if (line.kind === "FEEDBACK")
    return (
      <li>
        <Feedback text={line.text} />
      </li>
    );
  return (
    <li className={cn("grid max-w-[min(85%,65ch)] gap-1 rounded-lg p-3", theirs ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-accent text-accent-foreground")}>
      <span className="text-xs font-semibold">{whoSaid(line)}</span>
      <p className="whitespace-pre-wrap break-words">
        <InlineCode>{line.text}</InlineCode>
      </p>
    </li>
  );
}

/** There's no other copy, so it asks first. */
function ClearChat({ onClear, disabled }: { onClear: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          Clear this chat
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear this chat?</DialogTitle>
          <DialogDescription>There&apos;s no other copy, so download it first if you want to keep it. A file you download stays on this computer until you delete it. Hints you&apos;ve had stay, and the messages you sent still count.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button
            onClick={() => {
              setOpen(false);
              onClear();
            }}
          >
            Clear it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Saves the chat on the fellow's own computer. The page has every line already, so nothing is asked for. */
function download(title: string, lines: ChatLine[]) {
  const { name, text } = chatFile({ title, lines, now: new Date() });
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers read the file only after the click is over.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * The chat with the interviewer, who starts it by giving them the problem. `beside` puts a control next to Send that can
 * fill the message box, for example a microphone.
 */
export function InterviewChat({ title, opening, talk, changed, ready = true, beside }: { /** The problem's title, for the file they can download. */ title: string; /** The problem, as the interviewer's first turn. */ opening: ReactNode; talk: Talk; /** They changed their work since the last answer from the server. */ changed: boolean; /** False until the page can send anything. */ ready?: boolean; beside?: (box: MessageBox) => ReactNode }) {
  const { interview, lines, kept, sending, problem, help, say } = talk;
  const { out, common, closed } = interview;
  const elsewhere = kept.ready ? interview.sent - lines.filter(({ kind }) => kind === "MESSAGE").length : 0;
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  /** Whether they're at the end of the chat. If they went up to read something, a reply doesn't take them away from it. */
  const atEnd = useRef(true);
  // The server has the last word. This only opens the buttons again after a change.
  const stuck = changed && (interview.stuck === "empty" || interview.stuck === "locked") ? null : interview.stuck;
  const done = changed && interview.done === "empty" ? null : interview.done;

  // Until someone says something, it stays at the top, where the problem starts.
  const talking = lines.length > 0 || sending || help !== null;
  useEffect(() => {
    if (!log.current) return;
    // Also when the first message couldn't be sent, or they cleared the chat.
    if (!talking) log.current.scrollTop = 0;
    // What they send themselves is always shown.
    else if (sending || atEnd.current) log.current.scrollTop = log.current.scrollHeight;
    else return;
    atEnd.current = true;
  }, [talking, lines.length, sending, help]);

  function backToProblem() {
    log.current?.scrollTo({ top: 0 });
    log.current?.focus({ preventScroll: true });
  }

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    if (await say({ action: "message", text: message })) {
      // They may have typed on while it was answering. That stays.
      setText((now) => (now.startsWith(text) ? now.slice(text.length).trimStart() : now));
    }
  }
  function onKeyDown(event: KeyboardEvent) {
    // Enter sends and Shift + Enter starts a new line. While an accent or a character is being put together, Enter belongs to that.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessagesSquare className="size-5 text-primary" aria-hidden="true" /> Interviewer
        </CardTitle>
        {talking && (
          <Button type="button" variant="outline" size="sm" onClick={backToProblem}>
            <ArrowUp aria-hidden="true" /> Back to the problem
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        <div ref={log} role="log" aria-label="Chat with the interviewer" tabIndex={0} className="max-h-[max(28rem,80dvh)] overflow-y-auto" onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => (atEnd.current = scrollHeight - scrollTop - clientHeight < 40)}>
          <ol className="grid gap-3">
            <li className="mr-auto grid w-full max-w-[72ch] min-w-0 gap-3 rounded-lg bg-accent p-3 text-accent-foreground">
              <span className="text-xs font-semibold">Interviewer</span>
              {opening}
            </li>
            {out !== "off" && <li className="mr-auto max-w-[min(85%,65ch)] rounded-lg bg-accent p-3 text-accent-foreground">Ask me about anything that leaves out. Before you build, tell me your plan.</li>}
            {elsewhere > 0 && (
              <li className="text-sm text-muted-foreground">
                {elsewhere === 1 ? "1 message you sent isn't" : `${elsewhere} messages you sent aren't`} in this browser.
              </li>
            )}
            {lines.map((line) => (
              <Line key={line.position} line={line} />
            ))}
            {sending && <li className="mr-auto rounded-lg bg-accent p-3 text-accent-foreground">One moment…</li>}
          </ol>
        </div>
        {/* The problem above isn't in here, so they can read it before the page has loaded. */}
        <div className="grid gap-4" inert={!ready}>
          {help && (
            <p role="alert" className="flex gap-3 rounded-lg border-2 border-primary p-4">
              <LifeBuoy className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              {help}
            </p>
          )}
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          {(closed || out !== null) && text.trim() && (
            <div className="grid gap-1 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold">You wrote this, and it wasn&apos;t sent:</p>
              <p className="whitespace-pre-wrap break-words">{text}</p>
            </div>
          )}
          {closed ? (
            <p className="text-sm text-muted-foreground">This is turned in, so the chat is closed.</p>
          ) : (
            <>
              {out === null && (
                <div className="grid gap-2">
                  <p id="message-note" className="max-w-prose text-sm text-muted-foreground">
                    What you write here and your work go to Claude the way you wrote them. Your account isn&apos;t sent.
                  </p>
                  <Label htmlFor="message">Your message</Label>
                  <Textarea id="message" rows={2} value={text} maxLength={MAX_MESSAGE_CHARS} aria-describedby="message-note message-keys" onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" disabled={sending || !text.trim()} onClick={send}>
                      <Send aria-hidden="true" /> Send
                    </Button>
                    {beside?.({ text, setText, disabled: sending })}
                    <span id="message-keys" className="text-sm text-muted-foreground">
                      Enter sends. Shift and Enter starts a new line.
                    </span>
                  </div>
                </div>
              )}
              <div className="grid gap-2 border-t border-border pt-4">
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={sending || stuck !== null} onClick={() => void say({ action: "stuck" })}>
                    I&apos;m stuck
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={sending || done !== null} onClick={() => void say({ action: "done" })}>
                    {interview.next === "question" ? <>I&apos;m done</> : lines.some(({ kind }) => kind === "FEEDBACK") ? "Get feedback again" : "Get my feedback"}
                  </Button>
                </div>
                {stuck && <p className="text-sm text-muted-foreground">{stuck === "locked" && out === null ? "Give it another try, or tell me what you tried. Then the next hint opens." : WHY_NO_HINT[stuck]}</p>}
                {interview.next === "feedback" && !done && <p className="text-sm text-muted-foreground">Feedback is on your work and on how you talked it through. If you change your work, you can ask again.</p>}
                {done && done !== stuck && <p className="text-sm text-muted-foreground">{WHY_NOT_DONE[done]}</p>}
              </div>
            </>
          )}
          {common && !closed && (
            <section aria-label="What people usually ask" className="grid gap-3 rounded-lg border border-border p-4">
              {out && <p>{OUT[out]}</p>}
              <dl className="grid gap-3">
                {common.map(({ question, answer }) => (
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
            </section>
          )}
          <div className="grid gap-2 border-t border-border pt-4">
            <p className="max-w-prose text-sm text-muted-foreground">{out === "off" ? "You don't have to talk to turn in your work." : "This is practice. You aren't graded by AI, and nothing you say here has any bearing on the FE ladder. Your TA can't read it. You don't have to talk to turn in your work."}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">
                {kept.stays ? "This chat is only in this browser. On a shared computer, clear it before you go." : "Your browser didn't keep this chat, so it goes when you leave the page."} CTP counts your messages, and doesn&apos;t save what they say.
              </p>
              {lines.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => download(title, lines)}>
                    <Download aria-hidden="true" /> Download this chat
                  </Button>
                  {kept.lines.length > 0 && <ClearChat onClear={kept.clear} disabled={sending} />}
                </div>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
