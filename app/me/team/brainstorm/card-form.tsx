"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DONE, MAX_TITLE, TYPES, type Card, type CardLink, type Step } from "@/lib/brainstorm/board";
import { SIZES, type Size } from "@/lib/team-plan/sizes";

const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm";
export const linkName = ({ title, team }: CardLink) => `${title}${team ? ` (${team})` : ""}`;

type Take = (step: Step) => Promise<string | null>;
/** Changes a card. What someone types stays, also when a teammate changes the same card meanwhile. */
export function CardForm({ card, among, help, onStep, onClose }: { /** As it is now. */ card: Card | null; /** What it can wait for. */ among: CardLink[]; /** The note on the page about where to get help. */ help: { words: string } | null; /** Gives back why it didn't work. */ onStep: Take; onClose: () => void }) {
  const id = useId();
  const [seen, setSeen] = useState(card);
  const [title, setTitle] = useState(card?.title ?? "");
  const [text, setText] = useState(card?.text ?? "");
  const [size, setSize] = useState<Size | null>(card?.size ?? null);
  const [type, setType] = useState(card?.type ?? null);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [says, setSays] = useState("");
  /** The form covers the page, so a note that comes while it's open is here too. What someone is typing keeps the keyboard. */
  const [before] = useState(help);
  const helpHere = help !== before && !busy ? help : null;
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (helpHere) note.current?.scrollIntoView({ block: "center" });
  }, [helpHere]);
  const dirty = seen !== null && (title !== seen.title || text !== seen.text || size !== seen.size || type !== seen.type);
  useAskBeforeLeaving(() => dirty, "What you typed on this card isn't saved. Leave anyway?");
  if (!seen) return null;
  const isNew = seen.url === null;
  const theirs = card && card.rev !== seen.rev ? card : null;
  async function step(what: Step, then?: () => void) {
    if (busy) return;
    setBusy(true);
    setSays("");
    const why = await onStep(what);
    setBusy(false);
    if (why) setSays(why);
    else then?.();
  }
  const links = card?.blockedBy ?? [];
  const others = among.filter(({ key }) => key !== seen.key && !links.some((one) => one.key === key));
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy && (!dirty || window.confirm("What you typed on this card isn't saved. Close it anyway?"))) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{seen.title}</DialogTitle>
          <DialogDescription>{isNew ? "It's only on this board until it's an issue on GitHub." : "It's an issue on GitHub. What you change here waits on the board until you make it there."}</DialogDescription>
        </DialogHeader>
        {helpHere && (
          <div ref={note} role="group" aria-label="Where to get help" className="rounded-lg border-2 border-primary p-4">
            <p role="alert">{helpHere.words}</p>
          </div>
        )}
        {theirs && (
          <div role="status" className="grid gap-1 rounded-lg border-2 border-chart-2 p-3">
            <p className="font-medium">Someone changed this card. It says now:</p>
            <p className="wrap-anywhere">{theirs.title}</p>
            {theirs.text && <p className="text-sm wrap-anywhere whitespace-pre-wrap">{theirs.text}</p>}
            <p className="text-sm">Size: {theirs.size ? SIZES[theirs.size].name : "none"}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => { setSeen(theirs); setTitle(theirs.title); setText(theirs.text); setSize(theirs.size); setType(theirs.type); setSays(""); }}>Take theirs</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => { setSeen(theirs); setSays(""); }}>Keep mine</Button>
            </div>
          </div>
        )}
        {!card && <p role="status">This card isn&apos;t on the board anymore. Copy what you need from here.</p>}
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) void step({ is: "edit", card: seen.key, rev: seen.rev, title: title.trim(), text: text.trim(), size, ...(type && { type }) }, onClose);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-title`}>Title</Label>
            <Input id={`${id}-title`} value={title} maxLength={MAX_TITLE} readOnly={busy} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-text`}>{isNew ? "Done when" : "Add at the end"}</Label>
            <Textarea id={`${id}-text`} rows={4} value={text} maxLength={MAX_DONE} readOnly={busy} aria-describedby={`${id}-help`} onChange={(event) => setText(event.target.value)} />
            <p id={`${id}-help`} className="text-sm text-muted-foreground">{isNew ? "What someone can check, one thing on each line." : "What's on GitHub already stays as it is."}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${id}-size`}>Size</Label>
              <select id={`${id}-size`} className={SELECT} value={size ?? ""} disabled={busy} onChange={(event) => setSize((event.target.value || null) as Size | null)}>
                <option value="">No size yet</option>
                {Object.entries(SIZES).map(([key, { name, points }]) => <option key={key} value={key}>{name}, {points} {points === 1 ? "point" : "points"}</option>)}
              </select>
            </div>
            {type && (
              <div className="grid content-start gap-1.5">
                <Label htmlFor={`${id}-type`}>Kind</Label>
                <select id={`${id}-type`} className={SELECT} value={type} disabled={busy} onChange={(event) => setType(event.target.value as typeof type)}>
                  {TYPES.map((one) => <option key={one} value={one}>{one.slice("type: ".length)}</option>)}
                </select>
              </div>
            )}
          </div>
          {size === "large" && <p className="text-sm text-muted-foreground">A large one takes the whole sprint. Can it be two smaller ones?</p>}
          <div className="grid gap-2">
            {links.length > 0 && (
              <ul aria-label="Waits for" className="grid gap-1">
                {links.map((link) => (
                  <li key={link.key} className="flex items-center gap-2">
                    <span className="min-w-0 wrap-anywhere">{linkName(link)}</span>
                    {link.here && <Button type="button" size="icon" variant="ghost" disabled={busy} aria-label={`Doesn't wait for ${linkName(link)}`} onClick={() => void step({ is: "link", card: seen.key, by: link.key, on: false })}><X aria-hidden="true" className="size-4" /></Button>}
                  </li>
                ))}
              </ul>
            )}
            <Combobox
              label="Waits for"
              value={find}
              options={others.map((link) => ({ value: linkName(link), id: link.key }))}
              noMatch="No card or open issue with these words."
              placeholder="Find what has to be done first"
              onChange={setFind}
              onPick={({ id: by }) => {
                setFind("");
                if (by) void step({ is: "link", card: seen.key, by, on: true });
              }}
            />
          </div>
          <p role="alert" className="text-sm font-medium empty:sr-only">{says}</p>
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {isNew && <Button type="button" variant="outline" disabled={busy} onClick={() => window.confirm("Take this card off the board, for everyone? Nobody can get it back.") && void step({ is: "undo", card: seen.key }, onClose)}>Take it off</Button>}
              {!isNew && card && (card.closes ? <Button type="button" variant="outline" disabled={busy} onClick={() => void step({ is: "close", card: seen.key, on: false })}>Keep it open</Button> : <Button type="button" variant="outline" disabled={busy} onClick={() => void step({ is: "close", card: seen.key, on: true })}>We don&apos;t need it</Button>)}
              {!isNew && card && card.changes.length > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => void step({ is: "undo", card: seen.key }, onClose)}>Undo its changes</Button>}
            </div>
            <Button type="submit" disabled={busy || !card || theirs !== null || !title.trim()}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
