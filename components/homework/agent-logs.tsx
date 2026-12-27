"use client";

import { Check, ChevronRight, Copy, Download, Lock, type LucideIcon, MessagesSquare, SquareTerminal, Trash2, WandSparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { saveText } from "@/components/homework/save-text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { copyText } from "@/lib/copy-text";
import { keptPairs, readChats, readSessions, sessionTurns, turnsAsText, turnsOf, type AgentLogsFor, type KeptChatLog, type LogHomework, type Turn } from "@/lib/homework/agent-logs";
import { chatFile, drawingChatFile, sessionFile } from "@/lib/homework/chat-file";
import { drawWords, replyLines } from "@/lib/homework/draw-replies";
import { dropOldSessions, MAX_SESSIONS, SESSION_DAYS, type Session } from "@/lib/homework/kept-sessions";
import { cn } from "@/lib/utils";

const BLOCKED = "blocked";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

function look(userId: string): string {
  try {
    return JSON.stringify(keptPairs(localStorage, userId));
  } catch {
    return BLOCKED;
  }
}

/** Says for a few seconds that a copy worked, or that it didn't. */
function useCopy() {
  const [said, setSaid] = useState<{ what: string; worked: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy(what: string, text: string) {
    const worked = await copyText(text);
    clearTimeout(timer.current);
    setSaid({ what, worked });
    if (worked) timer.current = setTimeout(() => setSaid(null), 4_000);
  }
  return { said, copy };
}

/** One log: what it's about, and all of it once it's opened. `name` says which one the buttons are for. */
function LogRow({ icon: Icon, name, about, title, detail, turns, whole, onDownload, more }: { icon: LucideIcon; name: string; about: string; title: ReactNode; detail: string; turns: Turn[]; whole: string; onDownload: () => void; more?: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { said, copy } = useCopy();
  return (
    <li className="grid min-w-0 gap-3 p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3">
        <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-sm text-muted-foreground">{about}</p>
          {title}
          <p className="text-sm break-words text-muted-foreground">{detail}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
            <ChevronRight aria-hidden="true" className={open ? "rotate-90" : undefined} />
            {open ? "Close" : "Read"}
            <span className="sr-only"> {name}</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void copy("all", whole)}>
            {said?.what === "all" && said.worked ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} Copy all
            <span className="sr-only"> of {name}</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onDownload}>
            <Download aria-hidden="true" /> Download
            <span className="sr-only"> {name}</span>
          </Button>
          {more}
        </div>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {said && (said.worked ? "Copied." : "Your browser didn't let us copy. Open it and select the words instead.")}
      </p>
      {open && (
        <div id={id} role="region" aria-label={name} tabIndex={0} className="max-h-[70dvh] min-w-0 overflow-y-auto rounded-lg border border-border p-3">
          <ol className="grid gap-3">
            {turns.map(({ who, theirs, text, copied }, index) => (
              <li key={index} className={cn("grid min-w-0 gap-1 rounded-lg p-3", theirs ? "bg-secondary text-secondary-foreground" : "bg-accent text-accent-foreground")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{who}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void copy(String(index), copied ?? text)}>
                    {said?.what === String(index) && said.worked ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} Copy
                    <span className="sr-only">
                      {" "}
                      message {index + 1}, {who}
                    </span>
                  </Button>
                </div>
                <p className="max-w-[72ch] wrap-anywhere whitespace-pre-wrap">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

const KIND = {
  interview: { label: "interviewer chat", icon: MessagesSquare },
  drawing: { label: "drawing chat", icon: WandSparkles },
} as const;
const CANT_OPEN = "Homework you can't open now";

function ChatRow({ log, homework }: { log: KeptChatLog; homework: LogHomework | undefined }) {
  const { label, icon } = KIND[log.kind];
  const system = homework?.system ?? false;
  const turns = useMemo(() => turnsOf(log, system), [log, system]);
  const title = homework?.title ?? CANT_OPEN;
  const which = log.kind === "drawing" && log.number ? `, diagram ${log.number}` : "";
  const sent = turns.filter(({ theirs }) => theirs).length;

  function download() {
    const now = new Date();
    const words = drawWords(system);
    saveText(log.kind === "interview" ? chatFile({ title, system, lines: log.lines, now }) : drawingChatFile({ title: `${title}${which}`, turns: log.messages.map((message) => ({ said: message.text, reply: replyLines(message, words) })), now }));
  }

  return (
    <LogRow
      icon={icon}
      name={`${label}, ${title}${which}`}
      about={homework ? `Week ${homework.week}, ${label}${which}` : `${label[0]!.toUpperCase()}${label.slice(1)}${which}`}
      title={
        homework?.href ? (
          <AppLink href={homework.href} className="font-medium text-link underline-offset-4 hover:underline">
            {title}
          </AppLink>
        ) : (
          <p className="font-medium">{title}</p>
        )
      }
      detail={sent === 0 ? "Nothing from you yet" : sent === 1 ? "1 message from you" : `${sent} messages from you`}
      turns={turns}
      whole={turnsAsText(turns)}
      onDownload={download}
    />
  );
}

/** In the fellow's own time. It's only made in their browser. */
const whenOf = (at: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
const PREVIEW_CHARS = 120;

function SessionRow({ session: { text, at }, onDelete }: { session: Session; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  const turns = useMemo(() => sessionTurns(text), [text]);
  const when = whenOf(at);
  const name = `session from ${when}`;
  const start = (turns.find(({ theirs }) => theirs) ?? turns[0]!).text.replace(/\s+/g, " ");
  return (
    <LogRow
      icon={SquareTerminal}
      name={name}
      about="Coding agent session"
      title={<p className="font-medium">{when}</p>}
      detail={start.length > PREVIEW_CHARS ? `${start.slice(0, PREVIEW_CHARS)}…` : start}
      turns={turns}
      whole={text}
      onDownload={() => saveText(sessionFile({ text, now: new Date() }))}
      more={
        <Dialog open={asking} onOpenChange={setAsking}>
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <Trash2 aria-hidden="true" /> Delete
              <span className="sr-only"> {name}</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete this session?</DialogTitle>
              <DialogDescription>It goes from this browser, and CTP has no copy. What you put in your self-advocacy stays, and so does the session on the computer where you had it.</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setAsking(false)}>
                Keep it
              </Button>
              <Button onClick={onDelete}>Delete it</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      }
    />
  );
}

const LIST = "divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground";

/** The chats and sessions this browser kept for the fellow who's signed in, on their own dashboard. They're read here and sent nowhere. */
export function AgentLogs({ logs: { userId, homework, entry } }: { logs: AgentLogsFor }) {
  // Null on the server and for the first moment, when the browser hasn't been asked yet.
  const stored = useSyncExternalStore(subscribe, () => look(userId), () => null);
  const [deleted, setDeleted] = useState<"yes" | "no" | null>(null);
  const sessionsTitle = useRef<HTMLHeadingElement>(null);
  const about = useMemo(() => new Map(homework.map((item) => [item.itemId, item])), [homework]);
  const { chats, sessions } = useMemo(() => {
    const pairs = stored === null || stored === BLOCKED ? [] : (JSON.parse(stored) as [string, string][]);
    const place = ({ itemId }: KeptChatLog) => homework.findIndex((item) => item.itemId === itemId);
    const week = ({ itemId }: KeptChatLog) => about.get(itemId)?.week ?? 0;
    // The newest week first. What they can't open anymore goes last.
    return { chats: readChats(pairs, userId).sort((a, b) => week(b) - week(a) || place(a) - place(b)), sessions: readSessions(pairs, userId, new Date()) };
  }, [stored, userId, homework, about]);

  useEffect(() => {
    try {
      dropOldSessions(localStorage, new Date());
    } catch {
      // Turned off, and the page says so.
    }
  }, []);

  function remove({ key }: Session) {
    try {
      localStorage.removeItem(key);
      setDeleted("yes");
    } catch {
      setDeleted("no");
    }
    // Its button is gone, so the keyboard goes on from the list's title, after the dialog has closed.
    setTimeout(() => sessionsTitle.current?.focus({ preventScroll: true }), 0);
  }

  return (
    <section aria-labelledby="agent-logs" className="grid min-w-0 gap-6">
      <div className="grid gap-1">
        <h2 id="agent-logs" className="scroll-mt-20 font-heading text-xl font-semibold">
          Your agent logs
        </h2>
        <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          Only you see this, and only in this browser. CTP doesn&apos;t save these.
        </p>
        {entry && (
          <p className="mt-2 max-w-prose text-sm">
            Copy the parts that show good work into{" "}
            <Link href={entry.href} className="text-link underline underline-offset-4">
              {entry.title}
            </Link>
            . The TAs and the instructors of your track can read what you put there.
          </p>
        )}
      </div>
      {stored === null ? (
        <p className="text-muted-foreground">Looking in this browser…</p>
      ) : stored === BLOCKED ? (
        <p className="max-w-prose text-muted-foreground">Your browser doesn&apos;t let this page keep anything, so there&apos;s nothing here. Download a chat before you leave its homework.</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-3">
            <div>
              <h3 className="font-heading text-base font-semibold">Homework chats</h3>
              <p className="max-w-prose text-sm text-muted-foreground">With the interviewer, and about your drawings. They stay until you clear them on the homework&apos;s page, or clear your browser&apos;s data.</p>
            </div>
            {chats.length === 0 ? (
              <p className="max-w-prose text-muted-foreground">No chats in this browser yet. One you had in another browser or on another computer is only there.</p>
            ) : (
              <ul aria-label="Homework chats" className={LIST}>
                {chats.map((log) => (
                  <ChatRow key={log.id} log={log} homework={about.get(log.itemId)} />
                ))}
              </ul>
            )}
          </div>
          <div className="grid min-w-0 gap-3">
            <div>
              <h3 ref={sessionsTitle} tabIndex={-1} className="w-fit font-heading text-base font-semibold">
                Coding agent sessions
              </h3>
              <p className="max-w-prose text-sm text-muted-foreground">
                What you looked over in the log helper of your self-advocacy, such as a Claude Code session. The newest {MAX_SESSIONS} stay for {SESSION_DAYS} days. If your browser runs out of room, the oldest go first.
              </p>
              <p className="mt-1 max-w-prose text-sm">We hid the keys, passwords and email addresses that we recognized, and we can miss some. On a shared computer, delete your sessions before you go.</p>
            </div>
            <p role="status" className="text-sm text-muted-foreground empty:sr-only">
              {deleted === "yes" ? "The session is deleted." : deleted === "no" ? "Your browser didn't let us delete it. Clear your browser's data for this site instead." : ""}
            </p>
            {sessions.length === 0 ? (
              <p className="text-muted-foreground">No sessions in this browser.</p>
            ) : (
              <ul aria-label="Coding agent sessions" className={LIST}>
                {sessions.map((session) => (
                  <SessionRow key={session.key} session={session} onDelete={() => remove(session)} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
