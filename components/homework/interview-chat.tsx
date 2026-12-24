"use client";

import { Download, LifeBuoy, MessagesSquare, Send } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { WHY_NO_HINT } from "@/components/homework/hint-panel";
import { InlineCode } from "@/components/homework/inline-code";
import type { Talk } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chatFile, whoSaid } from "@/lib/homework/chat-file";
import { isTheirs, MAX_MESSAGE_CHARS, type ChatLine, type Interview } from "@/lib/homework/interview-state";
import { cn } from "@/lib/utils";

const OUT: Record<NonNullable<Interview["out"]>, string> = {
  off: "The interviewer is out right now. The buttons still work, and here's what people usually ask.",
  "problem-limit": "That's all the messages for this problem. The buttons still work, and here's what people usually ask.",
  "day-limit": "That's all the messages for today. They come back tomorrow, when you reload the page. The buttons still work, and here's what people usually ask.",
};

const WHY_NOT_DONE: Record<NonNullable<Interview["done"]>, string> = {
  empty: "“I'm done” opens once you've written something.",
  finished: "You've had both closing questions. Turn it in when you're ready.",
};

/** What a control beside the message box can read and change. */
export type MessageBox = { text: string; setText: (text: string) => void; disabled: boolean };

function Line({ line }: { line: ChatLine }) {
  const theirs = isTheirs(line.kind);
  return (
    <li className={cn("grid max-w-[85%] gap-1 rounded-lg p-3", theirs ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-accent text-accent-foreground")}>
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
 * The chat with the interviewer. `beside` puts a control next to Send that can
 * fill the message box, for example a microphone.
 */
export function InterviewChat({ title, talk, changed, beside }: { /** The problem's title, for the file they can download. */ title: string; talk: Talk; /** They changed their work since the last answer from the server. */ changed: boolean; beside?: (box: MessageBox) => ReactNode }) {
  const { interview, lines, kept, sending, problem, help, say } = talk;
  const { out, common, closed } = interview;
  const elsewhere = kept.ready ? interview.sent - lines.filter(({ kind }) => kind === "MESSAGE").length : 0;
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  // The server has the last word. This only opens the buttons again after a change.
  const stuck = changed && (interview.stuck === "empty" || interview.stuck === "locked") ? null : interview.stuck;
  const done = changed && interview.done === "empty" ? null : interview.done;

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines.length, sending, help]);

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
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessagesSquare className="size-5 text-primary" aria-hidden="true" /> Interviewer
        </CardTitle>
        <CardDescription>{out === "off" ? "You don't have to talk to turn in your work." : "What you write here and your work go to Claude the way you wrote them. Your account isn't sent. Your TA can't read it. You don't have to talk to turn in your work."}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div ref={log} role="log" aria-label="Chat with the interviewer" tabIndex={0} className="max-h-112 overflow-y-auto">
          <ol className="grid gap-3">
            {out !== "off" && (
              <li className="mr-auto max-w-[85%] rounded-lg bg-accent p-3 text-accent-foreground">
                Read the problem, then ask me about anything it leaves out. Before you build, tell me your plan.
              </li>
            )}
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
                <Label htmlFor="message">Your message</Label>
                <Textarea id="message" rows={2} value={text} maxLength={MAX_MESSAGE_CHARS} aria-describedby="message-keys" onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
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
                  I&apos;m done
                </Button>
              </div>
              {stuck && <p className="text-sm text-muted-foreground">{stuck === "locked" && out === null ? "Give it another try, or tell me what you tried. Then the next hint opens." : WHY_NO_HINT[stuck]}</p>}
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
      </CardContent>
    </Card>
  );
}
