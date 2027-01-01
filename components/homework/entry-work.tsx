"use client";

import Link from "next/link";
import { Check, CircleDashed, ExternalLink, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Lock } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { FoldOnPhone } from "@/components/ctp/fold-on-phone";
import { AddSession } from "@/components/homework/add-session";
import type { ChatToPick } from "@/components/homework/pick-turns";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { useKeptLogs } from "@/components/homework/use-kept-logs";
import { KIND } from "@/components/homework/week-list";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pickedOf, sessionTurns, turnsOf, turnsToPick } from "@/lib/homework/agent-logs";
import { DIMENSIONS, workLink, type Claims, type Dimension } from "@/lib/homework/entry";
import type { EntryActivity, PullToUse } from "@/lib/homework/entry-activity";
import type { EntryWorkFor, WorkItem } from "@/lib/homework/entry-work";

/** Agents takes turns from a chat, and the other three take a link. */
const LINKED = DIMENSIONS.filter(({ id }) => id !== "agents");

const LINK = "text-link underline underline-offset-4";

/** Whether a part can change here. All of them, until the entry is turned in. */
const Takes = createContext<(part: Dimension) => boolean>(() => true);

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

/** Something they can put in their entry by its link. Without a link it shows how it's going instead. `href` is its page here, and `first` the part it fits best. */
function Piece({ kind, title, href, link: its, state, first, claims, onUse }: { kind: ReactNode; title: string; href?: string | null; link: string | null; state?: ReactNode; first?: Dimension; claims: Claims; onUse: (dimension: Dimension, link: string) => void }) {
  const [open, setOpen] = useState(false);
  const takes = useContext(Takes);
  const places = LINKED.filter(({ id }) => takes(id));
  const link = places.length > 0 ? its : null;
  const usedIn = LINKED.filter(({ id }) => its !== null && claims[id].link.trim() === its);
  return (
    <li className="grid min-w-0 gap-2 py-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <div className="text-sm text-muted-foreground">{kind}</div>
          <p className="font-medium break-words">{!href ? title : href.startsWith("/") ? <AppLink href={href} className={LINK}>{title}</AppLink> : <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>{title} <ExternalLink className="inline size-3.5" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a>}</p>
        </div>
        {link ? (
          <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-label={`Use ${title}`} onClick={() => setOpen(!open)}>
            Use
          </Button>
        ) : (
          state
        )}
      </div>
      {usedIn.length > 0 && <In>In {usedIn.map(({ name }) => name).join(" and ")}</In>}
      {open && link && (
        <div role="group" aria-label={`Put ${title} in`} className="flex flex-wrap items-center gap-2 text-sm">
          <span>Put its link in:</span>
          {[...places].sort((a, b) => Number(b.id === first) - Number(a.id === first)).map(({ id, name }) => (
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

const PULL = {
  draft: { label: "Draft", Icon: GitPullRequestDraft },
  open: { label: "Open", Icon: GitPullRequest },
  merged: { label: "Merged", Icon: GitMerge },
  closed: { label: "Closed, not merged", Icon: GitPullRequestClosed },
  unknown: { label: "From before CTP's app", Icon: CircleDashed },
};
const GROUPS = [
  { id: "created", name: "You opened" },
  { id: "reviewed", name: "You reviewed", first: "collaboration" },
  { id: "commented", name: "You commented on", first: "collaboration" },
] as const;

function Pull({ pull: { link, number, title, state, isPrivate }, first, claims, onUse }: { pull: PullToUse; first?: Dimension; claims: Claims; onUse: (dimension: Dimension, link: string) => void }) {
  const { label, Icon } = PULL[state ?? "unknown"];
  const about = (
    <div className="mb-1 flex flex-wrap items-center gap-1.5">
      <Badge variant="outline" className="gap-1">
        <Icon className="size-3.5" aria-hidden="true" /> {label}
      </Badge>
      {isPrivate && "Private repo"}
    </div>
  );
  return <Piece kind={about} title={`#${number} ${title}`} href={link} link={link} first={first} claims={claims} onUse={onUse} />;
}

function OnGitHub({ activity: { gitHub, without }, claims, onUse }: { activity: EntryActivity; claims: Claims; onUse: (dimension: Dimension, link: string) => void }) {
  const groups = gitHub ? GROUPS.filter(({ id }) => gitHub[id].length > 0) : [];
  return (
    <Box title="On GitHub">
      {gitHub && groups.map(({ id, name, ...group }) => (
        <section key={id} aria-label={name}>
          <h4 className="font-medium">{name}</h4>
          <ul className="divide-y divide-border">
            {gitHub[id].map((pull) => (
              <Pull key={pull.link} pull={pull} first={"first" in group ? group.first : undefined} claims={claims} onUse={onUse} />
            ))}
          </ul>
        </section>
      ))}
      {gitHub && groups.length === 0 && <p className="text-muted-foreground">No pull request that you opened, reviewed or commented on this week.</p>}
      {groups.some(({ id }) => gitHub![id].some(({ isPrivate }) => isPrivate)) && <p className="text-sm text-muted-foreground">Not everyone who reads your entry can open a private repo, so say what you did there.</p>}
      <p className={gitHub ? "text-sm text-muted-foreground" : undefined}>
        {without.length > 0 && `We can't see the repo of ${new Intl.ListFormat("en").format(without)}, because it doesn't have CTP's GitHub app. `}
        For {gitHub ? "anything else" : "a pull request, a review or an issue"}, paste its link in your entry.
      </p>
    </Box>
  );
}

type Chat = ChatToPick & { id: string; week: number | null; about: string };

function ChatRow({ chat, claims, onPick }: { chat: Chat; claims: Claims; onPick: (chat: ChatToPick) => void }) {
  const isIn = pickedOf(chat.from, chat.turns, claims.agents.picked ?? []).size > 0;
  const takes = useContext(Takes);
  return (
    <li className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-medium break-words">{chat.title}</p>
        <p className="text-sm text-muted-foreground">{chat.about}</p>
        {isIn && <In>In Agents</In>}
      </div>
      {takes("agents") && (
        <Button type="button" size="sm" variant="outline" aria-label={`Pick a part of ${chat.title}, ${chat.about}`} onClick={() => onPick(chat)}>
          Pick a part
        </Button>
      )}
    </li>
  );
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const fromYou = (count: number) => (count === 1 ? "1 message from you" : `${count} messages from you`);

/** Everything they could use this week: homework from the server, and chats only this browser has. On a phone it's folded, so the writing isn't far down. */
export function EntryWork({ work: { week, items, homework, activity }, claims, takes = () => true, userId, cameBack, onUse, onPick }: { work: EntryWorkFor; claims: Claims; /** Which parts can change here. */ takes?: (part: Dimension) => boolean; userId: string; /** They were picking turns a moment ago, so the keyboard goes on from here. */ cameBack: boolean; onUse: (dimension: Dimension, link: string) => void; onPick: (chat: ChatToPick) => void }) {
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
  const canLink = ({ kind, submissionId }: WorkItem) => submissionId !== null && kind !== "TICK";
  const gitHub = activity.gitHub;
  const links = mine.filter(canLink).length + (gitHub ? new Set(GROUPS.flatMap(({ id }) => gitHub[id].map(({ link }) => link))).size : 0);
  // Only what still goes somewhere: a link in the other three parts, and turns of a chat in Agents.
  const toUse = (LINKED.some(({ id }) => takes(id)) ? links : 0) + (takes("agents") ? now.length : 0);
  const list = "divide-y divide-border";
  const row = (chat: Chat) => <ChatRow key={chat.id} chat={chat} claims={claims} onPick={onPick} />;
  const piece = (item: WorkItem) => {
    const { itemId, kind, href, title: name, state, submissionId } = item;
    return (
      <Piece
        key={itemId}
        kind={KIND[kind].label}
        title={name}
        href={href}
        link={submissionId && canLink(item) ? workLink(submissionId) : null}
        state={state === "not-excused" ? <span className="text-sm text-muted-foreground">Not excused</span> : <ProgressBadge progress={state} />}
        claims={claims}
        onUse={onUse}
      />
    );
  };
  return (
    <Takes value={takes}>
    <FoldOnPhone text={`Pick from your work this week (${toUse} to use)`} startsOpen={cameBack}>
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
          {takes("agents") && <AddSession userId={userId} onPick={(text) => onPick({ from: "session", title: "Coding session", turns: turnsToPick("session", sessionTurns(text)) })} />}
        </Box>
        {(activity.standups.length > 0 || activity.roles.length > 0) && (
          <Box title="Your team">
            {activity.roles.length > 0 && <p>{activity.sprint === 0 ? "Your role" : `Your role in Sprint ${activity.sprint}`}: {new Intl.ListFormat("en").format(activity.roles)}. <Link href="/me/advancement#role-badges" className="text-link underline underline-offset-4">Whether you met what its badge asks for</Link> is on your advancement page once the sprint is over.</p>}
            {activity.standups.map((standup) => (
              <section key={`${standup.week} ${standup.team}`} aria-label={`Standup, Week ${standup.week}, ${standup.team}`} className="grid gap-1">
                <h4 className="font-medium">Standup, Week {standup.week}</h4>
                <StandupToRead standup={standup} name={null} />
              </section>
            ))}
          </Box>
        )}
        <OnGitHub activity={activity} claims={claims} onUse={onUse} />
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
    </FoldOnPhone>
    </Takes>
  );
}
