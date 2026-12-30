"use client";

import { ArrowUp, Download, LifeBuoy, MessagesSquare, Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { More } from "@/components/advancement/card";
import { ClearChat } from "@/components/homework/clear-chat";
import { EnterNote, enterSends } from "@/components/homework/enter-sends";
import { WHY_NO_HINT } from "@/components/homework/hint-panel";
import { DrawnChanges } from "@/components/homework/describe-drawing";
import { InlineCode } from "@/components/homework/inline-code";
import { saveText } from "@/components/homework/save-text";
import { drawingName, type ChatDrawing } from "@/components/homework/use-chat-drawing";
import type { Talk } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chatFile, whoSaid } from "@/lib/homework/chat-file";
import { drawWords, messageType } from "@/lib/homework/draw-replies";
import { feedbackNote, INTERVIEWER_NOTE, isTheirs, MAX_MESSAGE_CHARS, type ChatLine, type Interview } from "@/lib/homework/interview-state";
import { cn } from "@/lib/utils";

const OUT: Record<NonNullable<Interview["out"]>, string> = {
  off: "The interviewer is out right now. The buttons still work, and here's what people usually ask.",
  "problem-limit": "That's all the messages for this problem. The buttons still work, and here's what people usually ask.",
  "day-limit": "That's all the messages for today. They come back tomorrow, when you reload the page. The buttons still work, and here's what people usually ask.",
};

/** The same for a TA or an instructor, who has no buttons. */
const OUT_LOOKING: typeof OUT = {
  off: "The interviewer is out right now. Here's what people usually ask.",
  "problem-limit": "That's all your messages for this problem. Here's what people usually ask.",
  "day-limit": "That's all your messages for today. They come back tomorrow, when you reload the page. Here's what people usually ask.",
};

const WHY_NOT_DONE: Record<NonNullable<Interview["done"]>, string> = {
  empty: "“I'm done” opens once you've written something.",
  answer: "There's a question above for you to answer. What comes next comes by itself.",
  finished: "That's both closing questions. Turn in your work when you're ready.",
};

/** What a control beside the message box can read and change. */
export type MessageBox = { text: string; setText: (text: string) => void; disabled: boolean };

const FEEDBACK_POINT = /^(Keep|Look again at|Next time): “/;

/** From when the interviewer gave feedback, in a chat this browser kept. Each part is a heading or a point on its own line, and what's said about it under that. */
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
      <p className="border-t border-border pt-3 text-sm text-muted-foreground">{feedbackNote(text)}</p>
    </div>
  );
}

/** One line of a chat, with who said it. */
export function Line({ line, children }: { line: ChatLine; /** What goes under the words. */ children?: ReactNode }) {
  const theirs = isTheirs(line.kind);
  if (line.kind === "FEEDBACK")
    return (
      <li>
        <Feedback text={line.text} />
      </li>
    );
  return (
    <li className={cn("grid max-w-[min(85%,65ch)] gap-1 rounded-lg p-3", theirs ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-accent text-accent-foreground", children && "w-full max-w-full")}>
      <span className="text-xs font-semibold">{whoSaid(line)}</span>
      <p className="whitespace-pre-wrap break-words">
        <InlineCode>{line.text}</InlineCode>
      </p>
      {children}
    </li>
  );
}

/**
 * The chat with the interviewer, who starts it by giving them the problem. `beside` puts a control next to Send that can
 * fill the message box, for example a microphone.
 */
export function InterviewChat({ looking = false, title, opening, talk, changed, ready = true, beside, drawing = null, fits = false, tests = false }: { /** The problem has tests, and how they went goes along. */ tests?: boolean; /** A TA or an instructor, who talks with it but has no work here. */ looking?: boolean; /** The problem's title, for the file they can download. */ title: string; /** The problem, as the interviewer's first turn. */ opening: ReactNode; talk: Talk; /** They changed their work since the last answer from the server. */ changed: boolean; /** False until the page can send anything. */ ready?: boolean; beside?: (box: MessageBox) => ReactNode; /** On a design problem: what they say is drawn goes in the drawing next to the chat. */ drawing?: ChatDrawing | null; /** It's next to the work, and stays there while that scrolls. */ fits?: boolean }) {
  const { interview, lines, kept, sending, problem, help, say } = talk;
  const { out, common, closed } = interview;
  const elsewhere = kept.ready ? interview.sent - lines.filter(({ kind, position }) => kind === "MESSAGE" && Number.isInteger(position)).length : 0;
  const words = drawWords(drawing?.type ?? "tables");
  /** No more messages for the interviewer, and the drawing still takes them. */
  const onlyDraws = drawing !== null && (out === "problem-limit" || out === "day-limit");
  const busy = sending || (drawing?.busy ?? false);
  const box = useRef<HTMLTextAreaElement>(null);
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
  }, [talking, lines, sending, help]);

  function backToProblem() {
    log.current?.scrollTo({ top: 0 });
    log.current?.focus({ preventScroll: true });
  }

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    if (drawing && onlyDraws) {
      setText("");
      return drawing.only(message);
    }
    if (await say({ action: "message", text: message })) {
      // They may have typed on while it was answering. That stays.
      setText((now) => (now.startsWith(text) ? now.slice(text.length).trimStart() : now));
    }
  }
  /** What was drawn from a message, under the reply to it. */
  function under(line: ChatLine) {
    const drawn = line.drawn && (drawing?.shown(line) ?? line.drawn);
    if (!drawn) return null;
    const backToBox = (what: () => void) => () => {
      what();
      // The button is gone now.
      box.current?.focus();
    };
    const undo = drawing?.undo(line) ?? null;
    return (
      <div className="mt-1 grid gap-2 border-t border-border pt-2">
        {drawing && (drawn.drawing === null || drawing.drawings.length > 1) && <p className="text-sm font-semibold break-words">{drawn.drawing === null ? "On a diagram you removed" : `On ${drawingName(drawing.drawings, drawn.drawing)}`}</p>}
        <DrawnChanges
          answer={drawn.answer}
          // Without the drawing next to it, there's nothing to put it in.
          state={drawn.state === "open" && (!drawing || closed) ? "not-used" : drawn.state}
          words={drawWords(messageType(drawn, drawing?.type ?? "tables"))}
          diagram={drawing?.drawings[drawn.drawing ?? -1]?.diagram ?? { nodes: [], edges: [] }}
          onUse={(next) => backToBox(() => drawing?.use(line, next))()}
          onDrop={backToBox(() => drawing?.drop(line))}
          onUndo={undo && backToBox(undo)}
        />
      </div>
    );
  }
  function onKeyDown(event: KeyboardEvent) {
    if (!enterSends(event)) return;
    event.preventDefault();
    void send();
  }

  return (
    // Until they write, the problem gets the room: a phone shows all of it.
    // Next to the work, all of it fits on the screen, so the message box stays in reach on a long page.
    <Card className={cn(fits && "lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col")}>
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
      <CardContent className={cn("grid gap-4", fits && "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto")}>
        {out !== "off" && <p className="max-w-prose text-sm text-muted-foreground">{INTERVIEWER_NOTE}</p>}
        <div ref={log} role="log" aria-label="Chat with the interviewer" tabIndex={0} className={cn("overflow-y-auto", talking ? "max-h-[max(28rem,80dvh)]" : "lg:max-h-[max(28rem,80dvh)]", fits && "lg:max-h-none lg:min-h-64 lg:flex-1")} onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => (atEnd.current = scrollHeight - scrollTop - clientHeight < 40)}>
          <ol className="grid gap-3">
            <li className="mr-auto grid w-full max-w-[72ch] min-w-0 gap-3 rounded-lg bg-accent p-3 text-accent-foreground">
              <span className="text-xs font-semibold">Interviewer</span>
              {opening}
            </li>
            {out !== "off" && <li className="mr-auto max-w-[min(85%,65ch)] rounded-lg bg-accent p-3 text-accent-foreground">Ask me about anything that leaves out. Before you build, tell me your plan.{drawing && ` When you say what's in your design, I show you how it looks, and it goes in when you press Use this. For example: ${words.example}`}</li>}
            {elsewhere > 0 && (
              <li className="text-sm text-muted-foreground">
                {elsewhere === 1 ? "1 message you sent isn't" : `${elsewhere} messages you sent aren't`} in this browser.
              </li>
            )}
            {lines.map((line) => (
              <Line key={line.position} line={line}>
                {under(line)}
              </Line>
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
          {(closed || (out !== null && !onlyDraws)) && text.trim() && (
            <div className="grid gap-1 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold">You wrote this, and it wasn&apos;t sent:</p>
              <p className="whitespace-pre-wrap break-words">{text}</p>
            </div>
          )}
          {closed ? (
            <p className="text-sm text-muted-foreground">This is turned in, so the chat is closed.</p>
          ) : (
            <>
              {drawing?.hasOld && (
                <p className="text-sm text-muted-foreground">
                  What you asked to draw before this was one chat is in <Link href="/me" className="underline underline-offset-4">your agent logs</Link>.
                </p>
              )}
              {(out === null || onlyDraws) && (
                <div className="grid gap-2">
                  {drawing && drawing.drawings.length > 1 && (
                    <p role="status" className="text-sm font-semibold break-words">
                      Drawing on {drawingName(drawing.drawings, drawing.at)}
                    </p>
                  )}
                  <Label htmlFor="message" className={cn(!onlyDraws && "sr-only")}>{onlyDraws ? "What to draw" : "Your message"}</Label>
                  <div className="flex items-end gap-2">
                    <Textarea ref={box} id="message" rows={Math.min(6, text.split("\n").length)} className="field-sizing-content max-h-48 min-h-10 flex-1 resize-none" value={text} placeholder={onlyDraws ? undefined : "Your message"} maxLength={MAX_MESSAGE_CHARS} aria-describedby={cn("message-note", text && "message-keys")} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
                    <Button type="button" disabled={busy || !text.trim()} onClick={send}>
                      <Send aria-hidden="true" /> Send
                    </Button>
                  </div>
                  {(beside || text) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {beside?.({ text, setText, disabled: busy })}
                      {text && <EnterNote id="message-keys" />}
                    </div>
                  )}
                  <div id="message-note" className="max-w-prose text-sm text-muted-foreground">
                    {looking ? "What you write here goes to Claude the way you wrote it. Your account isn't sent, and neither is anything you try in the answer or anything a fellow wrote." : "Claude gets your messages and your work. The platform doesn't show this chat to CTP staff or anyone else."}
                  </div>
                </div>
              )}
              {looking ? (
                <p className="border-t border-border pt-4 text-sm text-muted-foreground">Fellows also have “I&apos;m stuck” and “I&apos;m done” here. Those go by the work they saved, so you don&apos;t have them.</p>
              ) : (
                <div className="grid gap-2 border-t border-border pt-4">
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={busy || stuck !== null} onClick={() => void say({ action: "stuck" })}>
                      I&apos;m stuck
                    </Button>
                    {done !== "answer" && done !== "finished" && (
                      <Button type="button" variant="outline" size="sm" disabled={busy || done !== null} onClick={() => void say({ action: "done" })}>
                        I&apos;m done
                      </Button>
                    )}
                  </div>
                  {stuck && <p className="text-sm text-muted-foreground">{stuck === "locked" && out === null ? "Give it another try, or tell me what you tried. Then the next hint opens." : WHY_NO_HINT[stuck]}</p>}
                  {done && done !== stuck && <p className="text-sm text-muted-foreground">{WHY_NOT_DONE[done]}</p>}
                </div>
              )}
            </>
          )}
          {common && !closed && (
            <section aria-label="What people usually ask" className="grid gap-3 rounded-lg border border-border p-4">
              {out && <p>{(looking ? OUT_LOOKING : OUT)[out]}{onlyDraws && " You can also still say what to draw."}</p>}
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
          <div className="grid gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
            {looking && <p className="max-w-prose">This chat is yours, and the platform doesn&apos;t show it to anyone else. You can&apos;t read a fellow&apos;s chat, and they can&apos;t read yours.</p>}
            {/* Under the message box it says so too, and the box isn't always there. */}
            {!looking && (closed || (out !== null && out !== "off" && !onlyDraws)) && <p className="max-w-prose">The platform doesn&apos;t show this chat to CTP staff or anyone else.</p>}
            {lines.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 basis-72">{kept.stays ? "This chat is only in this browser. On a shared computer, clear it before you go." : "Your browser didn't keep this chat, so it goes when you leave the page."}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => saveText(chatFile({ title, lines, type: drawing?.type, now: new Date() }))}>
                    <Download aria-hidden="true" /> Download this chat
                  </Button>
                  {kept.lines.length > 0 && <ClearChat note={looking ? "The messages you sent still count." : "Hints you've had stay, and the messages you sent still count."} onClear={kept.clear} disabled={sending} />}
                </div>
              </div>
            )}
            <More text="More about this chat">
              <div className="grid max-w-prose gap-2">
                {!looking && out !== "off" && <p>{tests && "Claude also gets which tests pass. "}Your account isn&apos;t sent.</p>}
                {!looking && <p>{out !== "off" && "This is practice, and it has no bearing on the FE ladder. "}You don&apos;t have to talk to turn in your work.</p>}
                <p>CTP counts your messages, and doesn&apos;t save what they say.</p>
              </div>
            </More>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
