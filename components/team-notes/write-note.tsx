"use client";

import { useRouter } from "next/navigation";
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { SaysUnsaved } from "@/components/team-notes/notes-fold";
import { NoteToRead } from "@/components/team-notes/notes-to-read";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { onSignedOut } from "@/lib/auth/signed-out";
import { draftKey, dropOldDrafts, readDraft, type Draft } from "@/lib/team-notes/drafts";
import { MAX_FOLLOW_UP, MAX_NOTE, WORRIES, worryInWords, type TeamNote } from "@/lib/team-notes/notes";

import { sendNote } from "./send";

type Words = Pick<Draft, "worry" | "text" | "followUp">;
const NOTHING: Words = { worry: null, text: "", followUp: "" };
const never = () => () => {};

function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** False when the browser refuses to keep it. */
function store(key: string, draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

type Props = { userId: string; team: { id: string; name: string }; week: number; /** Their own note, when they wrote one. */ mine: TeamNote | null; /** What colleagues wrote about the same week. */ others: number };

/** Someone's own note about a team. What they type is kept in this browser until it's saved. */
export function WriteNote({ userId, team, week, mine, others }: Props) {
  const router = useRouter();
  const id = useId();
  const key = draftKey(userId, team.id, week);
  // Null on the server, and what this browser kept once the page is there.
  const keptText = useSyncExternalStore(never, () => stored(key), () => null);
  const [typed, setTyped] = useState<Draft | "none" | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [safe, setSafe] = useState(true);
  useEffect(() => {
    try {
      dropOldDrafts(localStorage);
    } catch {
      // This browser keeps none.
    }
    // They signed out in another tab, and what they typed here goes too.
    return onSignedOut(() => {
      setTyped("none");
      setOpen(false);
    });
  }, []);

  const draft = typed === "none" ? null : (typed ?? readDraft(keptText));
  const saved: Words = mine ? { worry: mine.worry, text: mine.text, followUp: mine.followUp } : NOTHING;
  const words: Words = draft ?? saved;
  const isSame = words.worry === saved.worry && words.text.trim() === saved.text && words.followUp.trim() === saved.followUp;
  const unsaved = draft !== null && !isSame;
  const say = useContext(SaysUnsaved);
  useEffect(() => say(unsaved), [say, unsaved]);
  // Someone who already has a note, or whose colleague wrote one, has a shorter page until they ask for the form.
  // Nothing else has these words when the browser refuses to keep them.
  useAskBeforeLeaving(() => !safe && draft !== null && !isSame, "Your browser doesn't keep what you wrote here. Leave anyway?");
  const showsForm = open || draft !== null || (!mine && others === 0);
  // What they pressed is gone when the form opens or closes, so the focus goes to the first thing that took its place.
  const box = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const at = `${showsForm} ${mine?.at}`;
  useEffect(() => {
    if (!pressed.current || document.activeElement !== document.body) return;
    const next = box.current?.querySelector<HTMLElement>("button:not([disabled])");
    next?.focus({ preventScroll: true });
  }, [at]);

  function change(next: Partial<Words>) {
    const now: Draft = { worry: words.worry, text: words.text, followUp: words.followUp, ...next, seen: draft ? draft.seen : (mine?.at ?? null), at: Date.now() };
    setTyped(now);
    setOpen(true);
    setProblem(null);
    setSafe(store(key, now));
  }
  function forget() {
    pressed.current = true;
    store(key, null);
    setTyped("none");
    setSafe(true);
    setOpen(false);
    setProblem(null);
  }
  async function save() {
    if (words.worry === null || words.text.trim() === "") {
      setProblem(words.worry === null ? "Say how worried you are first." : "Write why in a few words.");
      return;
    }
    setBusy(true);
    const answer = await sendNote("PUT", { teamId: team.id, week, worry: words.worry, text: words.text, followUp: words.followUp, seen: draft ? draft.seen : (mine?.at ?? null) });
    setBusy(false);
    if (answer.ok) {
      forget();
      toast.success(`Saved your note about ${team.name}`);
      router.refresh();
      return;
    }
    setProblem(answer.message);
    if (answer.status === 409) router.refresh();
  }
  async function remove() {
    const answer = await sendNote("DELETE", { id: mine!.id, seen: mine!.at });
    if (!answer.ok) toast.error("Your note is still there", { description: answer.message });
    else {
      forget();
      toast.success(`Deleted your note about ${team.name}`);
    }
    if (answer.ok || answer.status === 404 || answer.status === 409) router.refresh();
    return true;
  }

  const start = () => {
    pressed.current = true;
    setOpen(true);
  };
  if (!showsForm)
    return <div ref={box}>{mine ? (
      <NoteToRead note={mine}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={start}>Change<span className="sr-only"> your note about {team.name}</span></Button>
          <AskFirst name={`your note about ${team.name}`} title={`Delete your note about ${team.name}?`} body={<p>It&apos;s gone for everyone, with what you wanted to follow up. Notes of other people stay.</p>} doIt="Delete" doing="Deleting…" onYes={remove} />
        </div>
      </NoteToRead>
    ) : (
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={start}>Add your note<span className="sr-only"> about {team.name}</span></Button>
    )}</div>;

  // It was changed in another tab since this one began, so saving would write over that.
  const older = draft !== null && draft.seen !== (mine?.at ?? null);
  return (
    <div ref={box}><form
      aria-label={`Your note about ${team.name}`}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {older && (
        <div className="grid gap-2 rounded-lg border border-border bg-muted p-3">
          <p>{mine ? "You saved another version since you typed this. It says:" : "Your note was deleted since you typed this."}</p>
          {mine && <NoteToRead note={mine} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => { const now = { ...draft, seen: mine?.at ?? null, at: Date.now() }; setTyped(now); store(key, now); setProblem(null); }}>Keep what I typed</Button>
            {mine && <Button type="button" size="sm" variant="ghost" onClick={forget}>Use the saved one</Button>}
          </div>
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-worry`}>How worried are you?</Label>
        <Select value={words.worry === null ? "" : String(words.worry)} disabled={busy} onValueChange={(value) => { const worry = WORRIES.find((one) => String(one) === value); if (worry) change({ worry }); }}>
          <SelectTrigger id={`${id}-worry`} className="h-11 w-full text-base md:h-9 md:text-sm">
            <SelectValue placeholder="Pick one" />
          </SelectTrigger>
          <SelectContent>
            {WORRIES.map((worry) => (
              <SelectItem key={worry} value={String(worry)} className="min-h-11 md:min-h-0">
                {worryInWords(worry)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-text`}>Why</Label>
        <Textarea id={`${id}-text`} rows={3} maxLength={MAX_NOTE} value={words.text} disabled={busy} onChange={(event) => change({ text: event.target.value })} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-follow`}>Follow up next week (optional)</Label>
        <Input id={`${id}-follow`} maxLength={MAX_FOLLOW_UP} value={words.followUp} disabled={busy} onChange={(event) => change({ followUp: event.target.value })} />
      </div>
      {problem && <p role="alert" className="font-medium text-destructive">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy || older || isSame}>{busy ? "Saving…" : "Save"}<span className="sr-only"> your note about {team.name}</span></Button>
        {(draft !== null || mine || others > 0) && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={forget}>{draft && !isSame ? "Throw away what I typed" : "Close"}</Button>}
        <p role="status" className="text-sm text-muted-foreground">{draft && !isSame && !busy && (safe ? "Not saved yet. This browser keeps it for you." : "Not saved yet, and this browser can't keep it.")}</p>
      </div>
    </form></div>
  );
}
