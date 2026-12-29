"use client";

import { Download, LifeBuoy, MessagesSquare, Send } from "lucide-react";
import Link from "next/link";
import { useState, type KeyboardEvent } from "react";

import { ClearChat } from "@/components/homework/clear-chat";
import { Line } from "@/components/homework/interview-chat";
import { saveText } from "@/components/homework/save-text";
import { useInterview, type Post } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chatFile } from "@/lib/homework/chat-file";
import { isTheirs, MAX_MESSAGE_CHARS, type Interview } from "@/lib/homework/interview-state";

const LATER = { "problem-limit": "That's all the messages for this homework.", "day-limit": "That's all the messages for today. They come back tomorrow, when you reload the page." };

/** Two questions about the code in a set of questions, once it's turned in. Theirs to answer or to leave. */
export function FollowUps({ title, itemId, userId, first, post, changed, ready, beforeSend, onAnswered }: { title: string; itemId: string; userId: string; first: Interview; post: Post; /** They changed an answer since the server last looked. */ changed: boolean; ready: boolean; beforeSend: () => Promise<boolean>; onAnswered?: () => void }) {
  const { interview, lines, kept, sending, problem, help, say } = useInterview({ itemId, userId, first, post, beforeSend, onAnswered });
  const [text, setText] = useState("");
  const { out } = interview;
  const done = changed && interview.done === "empty" ? null : interview.done;
  // Only this browser has the question, so it's gone once they clear the chat, and it isn't in another browser.
  const last = lines.at(-1);
  const asked = last !== undefined && !isTheirs(last.kind);
  const canAnswer = done === "answer" && asked;

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    if (await say({ action: "message", text: message })) setText((now) => (now.startsWith(text) ? now.slice(text.length).trimStart() : now));
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessagesSquare className="size-5 text-primary" aria-hidden="true" /> Two follow-up questions
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="max-w-prose text-sm text-muted-foreground">
          An interviewer would ask about the code you wrote, so practice that here. It isn&apos;t graded, and the platform doesn&apos;t show this chat to CTP staff or anyone else.
        </p>
        {(lines.length > 0 || sending) && (
          <div role="log" aria-label="Follow-up questions">
            <ol className="grid gap-3">
              {lines.map((line) => (
                <Line key={line.position} line={line} />
              ))}
              {sending && <li className="mr-auto rounded-lg bg-accent p-3 text-accent-foreground">One moment…</li>}
            </ol>
          </div>
        )}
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
        <div className="grid gap-4" inert={!ready}>
          {out !== "off" && done !== "finished" && done !== "empty" && (
            <p id="follow-up-note" className="max-w-prose text-sm text-muted-foreground">
              It&apos;s AI, and it can be wrong. Your code here and what you write go to Claude the way you wrote them. Your account isn&apos;t sent, and neither is what you picked in the other questions.{" "}
              <Link href="/docs/interview-problems#who-reads-the-chat" className="underline underline-offset-4">
                Who reads the chat
              </Link>
            </p>
          )}
          {done === null && (
            <div className="grid gap-2">
              {out === "off" && <p className="text-sm text-muted-foreground">The interviewer is out right now, so these are two written questions. Answer them out loud.</p>}
              {out !== null && out !== "off" && <p className="text-sm text-muted-foreground">{LATER[out]} You can still get two written questions, and answer them out loud.</p>}
              <Button type="button" className="w-fit" disabled={sending} onClick={() => void say({ action: "done" })}>
                {lines.length > 0 ? "Ask me the next one" : "Ask me"}
              </Button>
            </div>
          )}
          {done === "empty" && <p className="text-sm text-muted-foreground">You didn&apos;t write any code in this one, so there&apos;s nothing to ask about.</p>}
          {!canAnswer && text.trim() && (
            <div className="grid gap-1 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold">You wrote this, and it wasn&apos;t sent:</p>
              <p className="whitespace-pre-wrap break-words">{text}</p>
            </div>
          )}
          {done === "answer" && !asked && <p className="max-w-prose text-sm text-muted-foreground">The question that waits for your answer isn&apos;t in this browser. You cleared the chat, or you asked in another browser. CTP doesn&apos;t save it.</p>}
          {canAnswer && (
            <div className="grid gap-2">
              <Label htmlFor="follow-up">Your answer to the interviewer</Label>
              <Textarea id="follow-up" rows={3} value={text} maxLength={MAX_MESSAGE_CHARS} aria-describedby="follow-up-note follow-up-keys" onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" disabled={sending || !text.trim()} onClick={send}>
                  <Send aria-hidden="true" /> Send
                </Button>
                <span id="follow-up-keys" className="text-sm text-muted-foreground">
                  Enter sends. Shift and Enter starts a new line.
                </span>
              </div>
            </div>
          )}
          {done === "finished" && <p className="text-sm text-muted-foreground">That&apos;s both questions.</p>}
          {lines.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">
                {kept.stays ? "This chat is only in this browser. On a shared computer, clear it before you go." : "Your browser didn't keep this chat, so it goes when you leave the page."} CTP counts your messages, and doesn&apos;t save what they say.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => saveText(chatFile({ title, lines, now: new Date() }))}>
                  <Download aria-hidden="true" /> Download this chat
                </Button>
                {kept.lines.length > 0 && <ClearChat note="The messages you sent still count." onClear={() => { kept.clear(); setText(""); }} disabled={sending} />}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
