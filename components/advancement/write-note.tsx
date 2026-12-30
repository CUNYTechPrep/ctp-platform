"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NORTH_STAR, MAX_PROMOTION_NOTE, type NoteToWrite, type PromotionNote } from "@/lib/badges/promotion-note";
import { weeksInWords } from "@/lib/team-badges/board";

/** What someone writes: the note, and the fellow's North Star. */
type Words = { text: string; star: string };
/** The note on the fellow's page, and when it was sent. Both null without one. */
type OnPage = { words: Words | null; at: string | null };
const same = (a: Words, b: Words) => a.text.trim() === b.text.trim() && a.star.trim() === b.star.trim();

/** The note after the last sprint. It starts from what was accepted, and the fellow sees nothing until someone sends it. */
export function WriteNote({ userId, name, write, sent, beside }: { userId: string; name: string; write: NoteToWrite; sent: PromotionNote | null; /** What helps to write the North Star. */ beside?: ReactNode }) {
  const { semesterId, sprint, weeks, draft, northStar, level, levelAt } = write;
  const router = useRouter();
  const id = useId();
  // Null until someone types, so the first version goes along with what's accepted above.
  const [typed, setTyped] = useState<Words | null>(null);
  // When the note was sent that was there when they started typing. With another one there now, they pick before anything is sent.
  const [base, setBase] = useState<string | null>(null);
  // What this page just sent or took back, until the page has it too. `over` and `page` are what the page had when it was sent.
  const [mine, setMine] = useState<(OnPage & { over: string | null; page: NoteToWrite }) | null>(null);
  // The level then. The box can still name it after it changed.
  const [levelThen, setLevelThen] = useState<string | null>(level);
  const [busy, setBusy] = useState(false);
  const at = sent?.sentAt ?? null;
  // Undo is in a toast, so it can be pressed after the page has changed.
  const latest = useRef({ over: at, page: write });
  useEffect(() => {
    latest.current = { over: at, page: write };
  }, [at, write]);
  // The page has a new `write` each time it's loaded again. Without a note there then, someone took it back.
  const caughtUp = mine !== null && (at === mine.at || (at === null ? write !== mine.page : at !== mine.over));
  if (caughtUp) setMine(null);
  const current: OnPage = mine && !caughtUp ? mine : { words: sent && { text: sent.text, star: sent.northStar ?? "" }, at };
  const words = typed ?? current.words ?? { text: draft, star: northStar ?? "" };
  const clash = typed !== null && base !== current.at;

  function type(next: Partial<Words>) {
    if (typed === null) {
      setBase(current.at);
      setLevelThen(level);
    }
    setTyped({ ...words, ...next });
  }

  function startOver() {
    const [was, from, then] = [typed, base, levelThen];
    setTyped(null);
    toast.success(current.words === null ? "Back to the first version" : "Back to what's on their page", {
      action: {
        label: "Undo",
        onClick: () => {
          setBase(from);
          setLevelThen(then);
          setTyped(was);
        },
      },
    });
  }

  const moved = (typed !== null && levelThen !== level) || (current.at !== null && levelAt !== null && levelAt > current.at);

  /** The words stay in the box, and Undo puts the same note back. */
  async function takeBack() {
    const { words: theirs, at: seen } = current;
    if (theirs === null || !(await save({ text: "", star: "" }, seen, `It isn't on ${name}'s page anymore`, () => void save(theirs, null, `It's on ${name}'s page again`)))) return;
    setBase(null);
    setTyped(typed ?? theirs);
    // The words can still name the level from before.
    setLevelThen(moved ? null : level);
  }

  async function save(next: Words, seen: string | null, done: string, undo?: () => void): Promise<boolean> {
    setBusy(true);
    // Before it goes out, because someone else's can be on the page by the time there's an answer.
    const before = latest.current;
    try {
      const response = await fetch("/api/admin/promotion-notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, semesterId, sprint, text: next.text.trim(), northStar: next.star.trim(), seen }) });
      if (response.ok) {
        const { sentAt } = (await response.json()) as { sentAt: string | null };
        toast.success(done, undo && { action: { label: "Undo", onClick: undo } });
        setMine({ words: next.text.trim() ? next : null, at: sentAt, ...before });
        // Words that were typed since stay.
        setBase(sentAt);
        setTyped((now) => (now && same(now, next) ? null : now));
        router.refresh();
        return true;
      }
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      toast.error("Nothing was sent", { description: body?.message ?? "Try again in a moment." });
      if (response.status === 409) {
        setMine(null);
        router.refresh();
      }
    } catch {
      toast.error("We couldn't tell if that was sent", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
    return false;
  }

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save(words, typed === null ? current.at : base, current.words !== null ? `${name} sees the change` : `It's on ${name}'s advancement page`);
      }}
    >
      {clash && (
        <div role="alert" className="grid gap-2 rounded-lg border border-border bg-muted px-3 py-2">
          <p className="font-semibold">{current.words === null ? `This note was taken back while you were writing, so ${name} doesn't have it now.` : "This note changed while you were writing. This is on their page now:"}</p>
          {current.words && <p className="max-w-prose wrap-anywhere whitespace-pre-wrap">{current.words.text}</p>}
          {current.words && <p className="max-w-prose wrap-anywhere">{current.words.star ? `North Star: ${current.words.star}` : "It has no North Star."}</p>}
          <div className="flex flex-wrap gap-2">
            {current.words !== null && (
              <Button type="button" size="sm" variant="outline" onClick={startOver}>
                Use theirs
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => setBase(current.at)}>
              Keep mine
            </Button>
          </div>
        </div>
      )}
      <Label htmlFor={id}>
        After Sprint {sprint}, {weeksInWords(weeks)}
      </Label>
      <Textarea id={id} rows={9} maxLength={MAX_PROMOTION_NOTE} value={words.text} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => type({ text: event.target.value })} />
      <p role="status" className="font-medium">
        {moved && `${name} is at ${level} now. That changed after this note was ${typed !== null && current.words === null ? "started" : "written"}, so check what it says.`}
      </p>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {current.words !== null ? `${name} has ${typed === null ? "this" : "a note"} on their page.` : `${name} sees nothing until you send it. It starts from the check marks and notes, so read it and change it.`} No email goes out.
      </p>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-star`}>{name}&apos;s North Star</Label>
        <Textarea id={`${id}-star`} rows={3} maxLength={MAX_NORTH_STAR} value={words.star} disabled={busy} aria-describedby={`${id}-star-about`} onChange={(event) => type({ star: event.target.value })} />
        <p id={`${id}-star-about`} className="text-sm text-muted-foreground">
          {level === "FE4" ? "One or two sentences about what to keep doing for their team." : "One or two sentences about how they get to FE4 with their team. It's a direction, not a condition."} {current.words === null && northStar && typed === null ? "This is the one from the last note." : words.star.trim() === "" ? "There's none yet, and you can send the note without it." : "It stays until you change it in a later note."}
        </p>
        {beside}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || clash || words.text.trim() === "" || (current.words !== null && same(words, current.words))}>
          {current.words !== null ? "Send the change" : "Send to their page"}
        </Button>
        {typed !== null && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={startOver}>
            Start over
          </Button>
        )}
        {current.words !== null && !clash && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void takeBack()}>
            Take it back
          </Button>
        )}
      </div>
    </form>
  );
}
