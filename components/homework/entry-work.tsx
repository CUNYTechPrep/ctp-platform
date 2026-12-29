"use client";

import { Check, Lock } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { AddSession } from "@/components/homework/add-session";
import type { ChatToPick } from "@/components/homework/pick-turns";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { useKeptLogs } from "@/components/homework/use-kept-logs";
import { KIND } from "@/components/homework/week-list";
import { Button } from "@/components/ui/button";
import { pickedOf, sessionTurns, turnsOf, turnsToPick } from "@/lib/homework/agent-logs";
import { DIMENSIONS, workLink, type Claims, type Dimension } from "@/lib/homework/entry";
import type { EntryWorkFor, WorkItem } from "@/lib/homework/entry-work";

/** Agents takes turns from a chat, and the other three take a link. */
const LINKED = DIMENSIONS.filter(({ id }) => id !== "agents");

function Box({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

const In = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-1.5 text-sm font-medium">
    <Check className="size-4 shrink-0 text-success" aria-hidden="true" /> {children}
  </p>
);

function Homework({ item, claims, onUse }: { item: WorkItem; claims: Claims; onUse: (dimension: Dimension, link: string) => void }) {
  const [open, setOpen] = useState(false);
  const link = item.submissionId && item.kind !== "TICK" ? workLink(item.submissionId) : null;
  const usedIn = LINKED.filter(({ id }) => link !== null && claims[id].link.trim() === link);
  return (
    <li className="grid min-w-0 gap-2 py-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-sm text-muted-foreground">{KIND[item.kind].label}</p>
          <p className="font-medium break-words">{item.href ? <AppLink href={item.href} className="text-link underline underline-offset-4">{item.title}</AppLink> : item.title}</p>
        </div>
        {link ? (
          <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-label={`Use ${item.title}`} onClick={() => setOpen(!open)}>
            Use
          </Button>
        ) : item.state !== "not-excused" ? (
          <ProgressBadge progress={item.state} />
        ) : (
          <span className="text-sm text-muted-foreground">Not excused</span>
        )}
      </div>
      {usedIn.length > 0 && <In>In {usedIn.map(({ name }) => name).join(" and ")}</In>}
      {open && link && (
        <div role="group" aria-label={`Put ${item.title} in`} className="flex flex-wrap items-center gap-2 text-sm">
          <span>Put its link in:</span>
          {LINKED.map(({ id, name }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant="secondary"
              disabled={claims[id].link.trim() === link}
              onClick={() => {
                onUse(id, link);
                setOpen(false);
              }}
            >
              {name}
              {claims[id].link.trim() && claims[id].link.trim() !== link ? " (replaces its link)" : ""}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

type Chat = ChatToPick & { id: string; week: number | null; about: string };

function ChatRow({ chat, claims, onPick }: { chat: Chat; claims: Claims; onPick: (chat: ChatToPick) => void }) {
  const isIn = pickedOf(chat.from, chat.turns, claims.agents.picked ?? []).size > 0;
  return (
    <li className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-medium break-words">{chat.title}</p>
        <p className="text-sm text-muted-foreground">{chat.about}</p>
        {isIn && <In>In Agents</In>}
      </div>
      <Button type="button" size="sm" variant="outline" aria-label={`Pick a part of ${chat.title}, ${chat.about}`} onClick={() => onPick(chat)}>
        Pick a part
      </Button>
    </li>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const fromYou = (count: number) => (count === 1 ? "1 message from you" : `${count} messages from you`);

/** Everything they could use this week: homework from the server, and chats only this browser has. */
export function EntryWork({ work: { week, items, homework }, claims, userId, cameBack, onUse, onPick }: { work: EntryWorkFor; claims: Claims; userId: string; /** They were picking turns a moment ago, so the keyboard goes on from here. */ cameBack: boolean; onUse: (dimension: Dimension, link: string) => void; onPick: (chat: ChatToPick) => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (cameBack) title.current?.focus({ preventScroll: true });
  }, [cameBack]);
  const { is, chats, sessions } = useKeptLogs(userId, homework);
  const about = new Map(homework.map((item) => [item.itemId, item]));
  const all: Chat[] = [
    ...sessions.map(({ key, text, at }): Chat => {
      const turns = turnsToPick("session", sessionTurns(text));
      return { id: key, week: null, from: "session", title: "Coding session", about: `Added ${DAY.format(new Date(at))}`, turns };
    }),
    ...chats.map((log): Chat => {
      const item = about.get(log.itemId);
      const from = log.kind;
      const turns = turnsToPick(from, turnsOf(log, item?.type ?? "tables"));
      const kind = from === "interview" ? "Interviewer chat" : log.kind === "drawing" && log.number ? `Drawing chat ${log.number}` : "Drawing chat";
      return { id: log.id, week: item?.week ?? 0, from, title: item?.title ?? "Homework you can't open anymore", about: `${kind}, ${fromYou(turns.filter(({ who }) => who === "You").length)}`, turns };
    }),
  ].filter(({ turns }) => turns.length > 0);
  // A session has no week, so it's always on top.
  const now = all.filter((chat) => chat.week === null || chat.week === week);
  const earlier = all.filter((chat) => chat.week !== null && chat.week !== week);
  const mine = items.filter((item) => item.week === week);
  const older = items.filter((item) => item.week !== week && item.submissionId !== null);
  const list = "divide-y divide-border";
  const row = (chat: Chat) => <ChatRow key={chat.id} chat={chat} claims={claims} onPick={onPick} />;
  const piece = (item: WorkItem) => <Homework key={item.itemId} item={item} claims={claims} onUse={onUse} />;
  return (
    <div className="grid min-w-0 gap-4">
      <div>
        <h2 ref={title} tabIndex={-1} className="font-heading text-xl font-semibold outline-none">
          Your work this week
        </h2>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" /> Only you see this list. Pick what goes in your entry.
        </p>
      </div>
      <Box title="Homework" note="Your TAs and instructors can open the work itself, and CTP staff can't.">
        {mine.length > 0 ? <ul className={list}>{mine.map(piece)}</ul> : <p className="text-muted-foreground">Nothing else is out for Week {week}.</p>}
      </Box>
      <Box title="Your AI chats" note="Only you see these. This browser keeps them, and CTP doesn't save them. The turns you pick go in Agents.">
        {is === "looking" ? (
          <p className="text-muted-foreground">Looking in this browser…</p>
        ) : (
          <>
            {is === "blocked" && <p>Your browser doesn&apos;t let this page keep anything, so no chats are here. You can still add a coding session.</p>}
            {now.length > 0 ? <ul className={list}>{now.map(row)}</ul> : is === "ready" && <p className="text-muted-foreground">No chats from this week are in this browser. If you used another one, open this page there.</p>}
          </>
        )}
        <AddSession userId={userId} onPick={(text) => onPick({ from: "session", title: "Coding session", turns: turnsToPick("session", sessionTurns(text)) })} />
      </Box>
      <Box title="On GitHub">
        <p>For a pull request, a review or an issue, paste its link in your entry. The platform doesn&apos;t collect them.</p>
      </Box>
      {older.length + earlier.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">Other weeks</summary>
          <div className="mt-4 grid min-w-0 gap-4">
            {older.length > 0 && (
              <Box title="Earlier homework">
                <ul className={list}>{older.map(piece)}</ul>
              </Box>
            )}
            {earlier.length > 0 && (
              <Box title="Chats from other weeks">
                <ul className={list}>{earlier.map(row)}</ul>
              </Box>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
