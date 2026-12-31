"use client";

import { Check, CircleHelp, Minus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Outside } from "@/components/team-plan/lines";
import { Button } from "@/components/ui/button";
import type { PublishList, Row } from "@/lib/brainstorm/outgoing";
import type { BoardPage } from "@/lib/brainstorm/shapes";

import { askForList, publish } from "./send";

const changes = (count: number) => (count === 1 ? "1 change" : `${count} changes`);
const SAYS = { waiting: null, sending: null, done: { icon: Check, word: "Done" }, skipped: { icon: Minus, word: "Not done" }, unknown: { icon: CircleHelp, word: "Not sure" } } as const;

/** Shows everything that would go to GitHub, and sends exactly that with one press. */
export function Publish({ page, onPress, onDone }: { page: Pick<BoardPage, "teamId" | "sprint" | "publishing">; onPress: () => void; onDone: () => void }) {
  const id = useId();
  const [list, setList] = useState<PublishList | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<"list" | "publish" | null>(null);
  const [trouble, setTrouble] = useState("");
  const { publishing } = page;
  useAskBeforeLeaving(() => busy === "publish", "It's still publishing, and only this page says what became of each change. Leave anyway?");
  /** Where the keyboard goes next, because the button that was pressed is gone by then. */
  const next = useRef(false);
  const start = useRef<HTMLParagraphElement>(null);
  const look = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!next.current || busy) return;
    next.current = false;
    (start.current ?? look.current)?.focus();
  });

  async function see() {
    if (busy) return;
    next.current = true;
    setBusy("list");
    setTrouble("");
    setRows(null);
    const answer = await askForList(page);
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
    onPress();
    setTrouble("");
    const answer = await publish(list.id);
    setBusy(null);
    // A list is good for one press.
    setList(null);
    if (typeof answer === "string") setTrouble(answer);
    else setRows(answer.rows);
    onDone();
  }

  const status = busy === "list" ? "Asking GitHub how things are there…" : publishing ? `Publishing: ${publishing.done} of ${publishing.all}. It makes one change a second.` : busy === "publish" ? "Publishing. It makes one change a second, so leave this page open." : "";
  return (
    <div role="group" aria-label="Publish the board" className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      {!list && <Button ref={look} type="button" className="w-fit aria-disabled:opacity-50" aria-disabled={busy !== null || publishing !== null || undefined} onClick={() => { if (!publishing) void see(); }}>See what goes to GitHub</Button>}
      <p role="status" className="text-sm empty:sr-only">{status}</p>
      {trouble && <p role="alert" className="font-medium">{trouble}</p>}
      {list && (
        <>
          {list.rows.length === 0 ? <p ref={start} tabIndex={-1}>There&apos;s nothing to publish yet.</p> : (
            <>
              <p ref={start} tabIndex={-1} className="scroll-mt-20 font-medium wrap-anywhere">This goes to {list.repo}</p>
              <Rows of={list.rows} label="What goes to GitHub" />
            </>
          )}
          {list.left.length > 0 && (
            <div className="grid gap-2">
              <p id={`${id}-stays`} className="font-medium">This stays on the board</p>
              <ul aria-labelledby={`${id}-stays`} className="list-disc pl-5 text-sm">{list.left.map(({ title, why }, index) => <li key={index} className="wrap-anywhere">{title}: {why}</li>)}</ul>
            </div>
          )}
          {list.rows.length > 0 && (
            <div className="grid gap-1 rounded-lg border-2 border-primary p-4">
              <p className="font-medium">Anyone can read this</p>
              <p className="text-sm">The repo is public, so these words are too, also for people outside CTP. {list.people.length === 0 ? "Nobody gets assigned." : `GitHub shows who's assigned: ${new Intl.ListFormat("en-US").format(list.people)}.`}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {list.rows.length > 0 && <Button type="button" className="aria-disabled:opacity-50" aria-disabled={busy !== null || undefined} onClick={() => void press()}>{busy === "publish" ? "Publishing…" : `Publish ${changes(list.rows.length)}`}</Button>}
            {busy === null && <Button type="button" variant="outline" onClick={() => { next.current = true; setList(null); }}>Not now</Button>}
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
