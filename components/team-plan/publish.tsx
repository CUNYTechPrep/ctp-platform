"use client";

import { Check, CircleHelp, Minus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Outside } from "@/components/team-plan/lines";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Published, PublishList, Row } from "@/lib/brainstorm/outgoing";

export const changes = (count: number) => (count === 1 ? "1 change" : `${count} changes`);
const SAYS = { waiting: null, sending: null, done: { icon: Check, word: "Done" }, skipped: { icon: Minus, word: "Not done" }, unknown: { icon: CircleHelp, word: "Not sure" } } as const;

const TIME = new Intl.DateTimeFormat("en-US", { timeStyle: "short" });
/** So long nothing changes before the page looks again by itself. */
const QUIET = 3_000;
/** So long the button waits when the list isn't the one that they were reading. */
const TO_READ = 4_000;
/** A row as they read it. Each new issue gets another mark with each list, and that's no change. */
const readAs = ({ title, url, does, text }: Row) => JSON.stringify([title, url, does, text?.replace(/\([0-9a-f]{16}\)$/, "") ?? null]);

type Words = { label: string; nothing: string; /** Above what isn't sent. */ stays: string; send: (count: number) => string; sending: string; later: string };
const BOARD: Words = { label: "Publish the board", nothing: "There's nothing to publish yet.", stays: "This stays on the board", send: (count) => `Publish ${changes(count)}`, sending: "Publishing…", later: "Not now" };

/** Above the work, because Publish can be a long way down. */
export const WaitsForPublish = ({ count, what }: { count: number; what: string }) => count > 0 && (
  <p>{count === 1 ? `1 ${what} has` : `${count} ${what}s have`} something that isn&apos;t on GitHub yet. <a href="#to-github" className="text-link underline underline-offset-4">Go to Publish</a></p>
);

/** Shows everything that would go to GitHub, and sends exactly that with one press. A string from the server says why something didn't work. */
export function Publish({ publishing, ask, send, words: its, of, asked = 0, pending = true, onOpen, onDone, onLater }: {
  /** How far a teammate's press is. */
  publishing: { done: number; all: number } | null;
  ask: (/** The page asks, and nobody pressed anything. */ byItself: boolean) => Promise<PublishList | string>;
  send: (list: string) => Promise<Published | string>;
  /** Where it isn't about a board. */
  words?: Partial<Words>;
  /** What the list is of, as it is now. With it, the list is there by itself once someone gets to it, and again when this changes. */
  of?: string;
  /** One more each time something else on the page asks for the list. */
  asked?: number;
  /** There's something to look at. */
  pending?: boolean;
  /** Whether the list is there to look at. */
  onOpen?: (open: boolean) => void;
  onDone: (rows: Row[] | null) => void;
  onLater?: () => void;
}) {
  const words = { ...BOARD, ...its };
  const id = useId();
  const [list, setList] = useState<PublishList | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<"list" | "publish" | null>(null);
  const [trouble, setTrouble] = useState("");
  /** What the list on the page was made of, or the last one that didn't work. */
  const [lookedAt, setLookedAt] = useState<string | null>(null);
  /** What's wrong is about the last look, so the next one that works takes it away. What went wrong with a press stays. */
  const aboutLook = useRef(false);
  /** What the last list said, until it's published. Null before the first one. */
  const read = useRef<readonly string[] | null>(null);
  /** The rows that weren't on that one. Null when it says the same, or it's the first one. */
  const [unread, setUnread] = useState<readonly string[] | null>(null);
  const [reading, setReading] = useState(false);
  const [changed, setChanged] = useState<Date | null>(null);
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => setReading(false), TO_READ);
    return () => clearTimeout(timer);
  }, [reading, changed]);
  const old = of !== undefined && list !== null && lookedAt !== of;
  useAskBeforeLeaving(() => busy === "publish", "It's still publishing, and only this page says what became of each change. Leave anyway?");
  /** Where the keyboard goes next, because the button that was pressed is gone by then. */
  const next = useRef(false);
  const start = useRef<HTMLParagraphElement>(null);
  const look = useRef<HTMLButtonElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!next.current || busy) return;
    next.current = false;
    // What went wrong gets it only when the button that had it is gone.
    (start.current ?? look.current ?? (document.activeElement === document.body ? said.current : null))?.focus();
  });

  /** The next list is the first one again. */
  function forget() {
    read.current = null;
    setUnread(null);
    setReading(false);
  }
  async function see(byItself = false) {
    if (busy) return;
    setBusy("list");
    setLookedAt(of ?? null);
    // The button goes away once the list is there.
    if (!byItself || (look.current !== null && document.activeElement === look.current)) next.current = true;
    if (!byItself) {
      setTrouble("");
      setRows(null);
    }
    const answer = await ask(byItself);
    setBusy(null);
    if (typeof answer === "string") {
      setList(null);
      setTrouble(answer);
      aboutLook.current = true;
    } else {
      if (aboutLook.current) setTrouble("");
      const says = answer.rows.map(readAs);
      const before = read.current;
      // The same words again change nothing, also not for how long the button still waits.
      if (before !== null && answer.rows.length > 0 && JSON.stringify(says) !== JSON.stringify(before)) {
        setUnread(says.filter((one) => !before.includes(one) || unread?.includes(one)));
        setReading(true);
        setChanged(new Date());
      }
      read.current = says;
      setList(answer);
    }
  }
  async function press() {
    if (busy || !list || old || reading) return;
    next.current = true;
    setBusy("publish");
    setTrouble("");
    const answer = await send(list.id);
    setBusy(null);
    // A list is good for one press.
    setList(null);
    setLookedAt(null);
    aboutLook.current = false;
    if (typeof answer === "string") setTrouble(answer);
    else {
      setRows(answer.rows);
      forget();
    }
    onDone(typeof answer === "string" ? null : answer.rows);
  }
  const isOpen = list !== null;
  // Before anything is drawn, so its buttons and the ones they take the place of are never there together.
  useLayoutEffect(() => onOpen?.(isOpen), [isOpen, onOpen]);
  const box = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  // A browser draws nothing by itself when someone comes back to a tab, and a look that was due meanwhile is still due.
  const [, comeBack] = useState(0);
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") comeBack((times) => times + 1); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const looks = of !== undefined && (pending || list !== null) && publishing === null;
  useEffect(() => {
    if (!looks || !box.current) return;
    const watch = new IntersectionObserver((all) => setInView(all.at(-1)!.isIntersecting));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [looks]);
  useEffect(() => {
    // What became of the last press stays until someone wants to go on.
    if (!looks || !inView || busy || rows || lookedAt === of) return;
    const timer = setTimeout(() => { if (document.visibilityState === "visible") void see(true); }, list ? QUIET : 300);
    return () => clearTimeout(timer);
  });
  const seen = useRef(asked);
  useEffect(() => {
    if (seen.current === asked) return;
    seen.current = asked;
    forget();
    void see();
  });

  const status = busy === "list" || (looks && inView && !rows && !trouble && lookedAt !== of) ? list ? "Something changed. Looking again…" : "Asking GitHub how things are there…" : publishing ? `Publishing: ${publishing.done} of ${publishing.all}. It makes one change a second.` : busy === "publish" ? "Publishing. It makes one change a second, so leave this page open." : list && unread ? "The list changed. Read it again." : "";
  if (!pending && !list && !rows && !trouble && !status) return null;
  return (
    <div ref={box} role="group" aria-label={words.label} className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      {!list && pending && (trouble || rows || publishing) && <Button ref={look} type="button" className="w-fit aria-disabled:opacity-50" aria-disabled={busy !== null || publishing !== null || undefined} onClick={() => { if (!publishing) void see(); }}>Look again</Button>}
      <p role="status" className={list && unread ? "font-medium" : "text-sm empty:sr-only"}>{status}</p>
      {trouble && <p ref={said} tabIndex={-1} role="alert" className="scroll-mt-20 font-medium">{trouble}</p>}
      {list && (
        <>
          {list.rows.length === 0 ? <p ref={start} tabIndex={-1}>{words.nothing}</p> : (
            <>
              <p ref={start} tabIndex={-1} className="scroll-mt-20 font-medium wrap-anywhere">This goes to {list.repo}</p>
              <Rows of={list.rows} label="What goes to GitHub" unread={unread ?? []} />
            </>
          )}
          {list.left.length > 0 && (
            <div className="grid gap-2">
              <p id={`${id}-stays`} className="font-medium">{words.stays}</p>
              <ul aria-labelledby={`${id}-stays`} className="list-disc pl-5 text-sm">{list.left.map(({ title, why }, index) => <li key={index} className="wrap-anywhere">{title}: {why}</li>)}</ul>
            </div>
          )}
          {list.rows.length > 0 && (
            <div className="grid gap-1 rounded-lg border-2 border-primary p-4">
              <p className="font-medium">Anyone can read this</p>
              <p className="text-sm">The repo is public, so these words are too, also for people outside CTP. {list.people.length === 0 ? "Nobody new gets assigned." : `GitHub shows who's assigned: ${new Intl.ListFormat("en-US").format(list.people)}.`}</p>
            </div>
          )}
          {/* The top of a long list can be far from the button. */}
          {busy !== "publish" && (old || busy === "list") ? <p className="text-sm">Something changed, so this list gets new first. Wait a moment.</p> : unread && changed && list.rows.length > 0 && <p className="text-sm font-medium">The list changed at {TIME.format(changed)}{unread.length > 0 && ", and what's new is marked"}. Read it again before you publish it.</p>}
          <div className="flex flex-wrap gap-3">
            {list.rows.length > 0 && <Button type="button" className="aria-disabled:opacity-50" aria-disabled={busy !== null || old || reading || undefined} onClick={() => void press()}>{busy === "publish" ? words.sending : words.send(list.rows.length)}</Button>}
            {busy === null && of === undefined && <Button type="button" variant="outline" onClick={() => { next.current = true; setList(null); onLater?.(); }}>{words.later}</Button>}
            {/* Someone can change on GitHub what keeps a card here, like a label that isn't there, and this page doesn't hear of that. */}
            {busy === null && of !== undefined && !old && (list.rows.length === 0 || list.left.length > 0) && <Button type="button" variant="outline" aria-disabled={publishing !== null || undefined} className="aria-disabled:opacity-50" onClick={() => { if (publishing) return; setList(null); void see(); }}>Look again</Button>}
          </div>
        </>
      )}
      {rows && (
        <>
          <p ref={start} tabIndex={-1} className="scroll-mt-20 font-medium">{`${rows.filter(({ result }) => result.is === "done").length} of ${changes(rows.length)} done`}</p>
          <Rows of={rows} label="What became of each change" />
        </>
      )}
    </div>
  );
}

function Rows({ of, label, unread = [] }: { of: readonly Row[]; label: string; /** The ones that weren't there when they read it. */ unread?: readonly string[] }) {
  return (
    <ul aria-label={label} className="grid min-w-0 gap-4">
      {of.map((row, index) => {
        const { title, url, does, text, before, result } = row;
        const said = SAYS[result.is];
        return (
          <li key={index} className="grid min-w-0 gap-1 border-t border-border pt-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="min-w-0 text-base font-medium wrap-anywhere">{url ? <Outside href={url}>{title}</Outside> : title}</p>
              {unread.includes(readAs(row)) && <Badge variant="secondary">New in this list</Badge>}
            </div>
            {said ? (
              <p className="flex items-start gap-2"><said.icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 wrap-anywhere">{said.word}{result.note && `. ${result.note}`}</span></p>
            ) : (
              <>
                {does.map((one) => <p key={one} className="wrap-anywhere">{one}</p>)}
                {before !== null && <details><summary className="w-fit cursor-pointer underline underline-offset-4">What it says on GitHub now</summary><p className="mt-2 whitespace-pre-wrap wrap-anywhere">{before || "Nothing yet."}</p></details>}
                {text && <p className="rounded-md bg-muted p-3 whitespace-pre-wrap wrap-anywhere">{text}</p>}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
