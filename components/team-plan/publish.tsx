"use client";

import { Check, CircleHelp, Minus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Outside } from "@/components/team-plan/lines";
import { Button } from "@/components/ui/button";
import type { Published, PublishList, Row } from "@/lib/brainstorm/outgoing";

export const changes = (count: number) => (count === 1 ? "1 change" : `${count} changes`);
const SAYS = { waiting: null, sending: null, done: { icon: Check, word: "Done" }, skipped: { icon: Minus, word: "Not done" }, unknown: { icon: CircleHelp, word: "Not sure" } } as const;

type Words = { label: string; nothing: string; /** Above what isn't sent. */ stays: string; send: (count: number) => string; sending: string; later: string };
const BOARD: Words = { label: "Publish the board", nothing: "There's nothing to publish yet.", stays: "This stays on the board", send: (count) => `Publish ${changes(count)}`, sending: "Publishing…", later: "Not now" };

/** Shows everything that would go to GitHub, and sends exactly that with one press. A string from the server says why something didn't work. */
export function Publish({ publishing, ask, send, words = BOARD, asked = 0, pending = true, quiet = false, onOpen, onPress, onDone, onLater }: {
  /** How far a teammate's press is. */
  publishing: { done: number; all: number } | null;
  ask: () => Promise<PublishList | string>;
  send: (list: string) => Promise<Published | string>;
  words?: Words;
  /** One more each time something else on the page asks for the list. */
  asked?: number;
  /** There's something to look at. */
  pending?: boolean;
  onPress?: () => void;
  /** Whether the list is there to look at. */
  onOpen?: (open: boolean) => void;
  /** Another button on the page is the main one. */
  quiet?: boolean;
  onDone: (rows: Row[] | null) => void;
  onLater?: () => void;
}) {
  const id = useId();
  const [list, setList] = useState<PublishList | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<"list" | "publish" | null>(null);
  const [trouble, setTrouble] = useState("");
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

  async function see() {
    if (busy) return;
    next.current = true;
    setBusy("list");
    setTrouble("");
    setRows(null);
    const answer = await ask();
    setBusy(null);
    if (typeof answer === "string") {
      setList(null);
      setTrouble(answer);
    } else setList(answer);
  }
  async function press() {
    if (busy || !list) return;
    next.current = true;
    setBusy("publish");
    onPress?.();
    setTrouble("");
    const answer = await send(list.id);
    setBusy(null);
    // A list is good for one press.
    setList(null);
    if (typeof answer === "string") setTrouble(answer);
    else setRows(answer.rows);
    onDone(typeof answer === "string" ? null : answer.rows);
  }
  const isOpen = list !== null;
  // Before anything is drawn, so its buttons and the ones they take the place of are never there together.
  useLayoutEffect(() => onOpen?.(isOpen), [isOpen, onOpen]);
  const seen = useRef(asked);
  useEffect(() => {
    if (seen.current === asked) return;
    seen.current = asked;
    void see();
  });

  const status = busy === "list" ? "Asking GitHub how things are there…" : publishing ? `Publishing: ${publishing.done} of ${publishing.all}. It makes one change a second.` : busy === "publish" ? "Publishing. It makes one change a second, so leave this page open." : "";
  if (!pending && !list && !rows && !trouble && !status) return null;
  return (
    <div role="group" aria-label={words.label} className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      {!list && pending && <Button ref={look} type="button" variant={quiet ? "outline" : "default"} className="w-fit aria-disabled:opacity-50" aria-disabled={busy !== null || publishing !== null || undefined} onClick={() => { if (!publishing) void see(); }}>See what goes to GitHub</Button>}
      <p role="status" className="text-sm empty:sr-only">{status}</p>
      {trouble && <p ref={said} tabIndex={-1} role="alert" className="scroll-mt-20 font-medium">{trouble}</p>}
      {list && (
        <>
          {list.rows.length === 0 ? <p ref={start} tabIndex={-1}>{words.nothing}</p> : (
            <>
              <p ref={start} tabIndex={-1} className="scroll-mt-20 font-medium wrap-anywhere">This goes to {list.repo}</p>
              <Rows of={list.rows} label="What goes to GitHub" />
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
          <div className="flex flex-wrap gap-3">
            {list.rows.length > 0 && <Button type="button" className="aria-disabled:opacity-50" aria-disabled={busy !== null || undefined} onClick={() => void press()}>{busy === "publish" ? words.sending : words.send(list.rows.length)}</Button>}
            {busy === null && <Button type="button" variant="outline" onClick={() => { next.current = true; setList(null); onLater?.(); }}>{words.later}</Button>}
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

function Rows({ of, label }: { of: readonly Row[]; label: string }) {
  return (
    <ul aria-label={label} className="grid min-w-0 gap-4">
      {of.map(({ title, url, does, text, before, result }, index) => {
        const said = SAYS[result.is];
        return (
          <li key={index} className="grid min-w-0 gap-1 border-t border-border pt-3 text-sm">
            <p className="text-base font-medium wrap-anywhere">{url ? <Outside href={url}>{title}</Outside> : title}</p>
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
