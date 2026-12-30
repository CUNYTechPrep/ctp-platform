"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_PROMOTION_NOTE, type NoteToWrite, type PromotionNote } from "@/lib/badges/promotion-note";
import { weeksInWords } from "@/lib/team-badges/board";

/** The note on the fellow's page: its words, and when it was sent. Both null without one. */
type OnPage = { text: string | null; at: string | null };

/** The note after the last sprint. It starts from what was accepted, and the fellow sees nothing until someone sends it. */
export function WriteNote({ userId, name, write, sent }: { userId: string; name: string; write: NoteToWrite; sent: PromotionNote | null }) {
  const { semesterId, sprint, weeks, draft, level, levelAt } = write;
  const router = useRouter();
  const id = useId();
  // Null until someone types, so the first version goes along with what's accepted above.
  const [typed, setTyped] = useState<string | null>(null);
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
  const current: OnPage = mine && !caughtUp ? mine : { text: sent?.text ?? null, at };
  const text = typed ?? current.text ?? draft;
  const clash = typed !== null && base !== current.at;

  function type(next: string) {
    if (typed === null) {
      setBase(current.at);
      setLevelThen(level);
    }
    setTyped(next);
  }

  function startOver() {
    const [was, from, then] = [typed, base, levelThen];
    setTyped(null);
    toast.success(current.text === null ? "Back to the first version" : "Back to what's on their page", {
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
    const { text: words, at: seen } = current;
    if (words === null || !(await save("", seen, `It isn't on ${name}'s page anymore`, () => void save(words, null, `It's on ${name}'s page again`)))) return;
    setBase(null);
    setTyped(typed ?? words);
    // The words can still name the level from before.
    setLevelThen(moved ? null : level);
  }

  async function save(next: string, seen: string | null, done: string, undo?: () => void): Promise<boolean> {
    setBusy(true);
    // Before it goes out, because someone else's can be on the page by the time there's an answer.
    const before = latest.current;
    try {
      const response = await fetch("/api/admin/promotion-notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, semesterId, sprint, text: next, seen }) });
      if (response.ok) {
        const { sentAt } = (await response.json()) as { sentAt: string | null };
        toast.success(done, undo && { action: { label: "Undo", onClick: undo } });
        setMine({ text: next || null, at: sentAt, ...before });
        // Words that were typed since stay.
        setBase(sentAt);
        setTyped((now) => (now?.trim() === next ? null : now));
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
        void save(text.trim(), typed === null ? current.at : base, current.text !== null ? `${name} sees the change` : `It's on ${name}'s advancement page`);
      }}
    >
      {clash && (
        <div role="alert" className="grid gap-2 rounded-lg border border-border bg-muted px-3 py-2">
          <p className="font-semibold">{current.text === null ? `This note was taken back while you were writing, so ${name} doesn't have it now.` : "This note changed while you were writing. This is on their page now:"}</p>
          {current.text !== null && <p className="max-w-prose wrap-anywhere whitespace-pre-wrap">{current.text}</p>}
          <div className="flex flex-wrap gap-2">
            {current.text !== null && (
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
      <Textarea id={id} rows={9} maxLength={MAX_PROMOTION_NOTE} value={text} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => type(event.target.value)} />
      <p role="status" className="font-medium">
        {moved && `${name} is at ${level} now. That changed after this note was ${typed !== null && current.text === null ? "started" : "written"}, so check what it says.`}
      </p>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {current.text !== null ? `${name} has ${typed === null ? "this" : "a note"} on their page.` : `${name} sees nothing until you send it. It starts from the check marks and notes, so read it and change it.`} No email goes out.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || clash || text.trim() === "" || text.trim() === current.text}>
          {current.text !== null ? "Send the change" : "Send to their page"}
        </Button>
        {typed !== null && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={startOver}>
            Start over
          </Button>
        )}
        {current.text !== null && !clash && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void takeBack()}>
            Take it back
          </Button>
        )}
      </div>
    </form>
  );
}
