"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "@/components/ui/sonner";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { sameText, textOf, WriteStandup, type StandupDraft } from "@/components/standup/write-standup";
import { Button } from "@/components/ui/button";
import { isEmptyStandup, type StandupChange, type StandupText } from "@/lib/standup/notes";
import type { StandupPerson, TeamStandup } from "@/lib/standup/service";

/** Your own version, or what the team wrote about someone else. */
const savedOf = ({ you, own, note }: StandupPerson) => (you ? own : note);
/** What someone typed, unless the note on the page says the same by now. */
function stillTyped(draft: StandupDraft | undefined, person: StandupPerson): StandupDraft | null {
  const saved = savedOf(person);
  const newer = draft !== undefined && draft.seen !== (saved?.at ?? null);
  // What's new on the page is what they saved here just before.
  if (newer && draft.kept && sameText(draft.kept, textOf(saved))) return sameText(draft.text, draft.kept) ? null : { ...draft, seen: saved?.at ?? null, kept: undefined };
  return !draft || (newer && (draft.saved || sameText(draft.text, textOf(saved)))) ? null : draft;
}

/** Saves one note. `problem` is what's wrong, or null when it's saved. `reached` is false offline, signed out or after an error of ours: loading the page again would take their words away then. */
async function send(change: StandupChange): Promise<{ problem: string | null; reached: boolean }> {
  const response = await fetch("/api/me/standup", { method: "PUT", signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) }).catch(() => null);
  if (response?.ok) return { problem: null, reached: true };
  if (!response) return { problem: "We couldn't tell if that was saved. Check your connection, then save again.", reached: false };
  const problem = `Not saved. ${((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "Try again in a moment."}`;
  return { problem, reached: response.status !== 401 && response.status < 500 };
}

type PersonProps = { person: StandupPerson; locked: boolean; writes: boolean; draft: StandupDraft | null; saving: boolean; onChange: (draft: StandupDraft | null) => void; onOpen: () => void; opened: boolean };

function Person({ person, locked, writes, draft, saving, onChange, onOpen, opened }: PersonProps) {
  const { name, you, note, own } = person;
  // Your own box is open when nothing is there yet, or when you want to say it differently. What's typed never goes away by itself.
  const open = draft !== null || (!locked && (you ? own !== null || note === null || opened : writes));
  return (
    <li className="grid gap-3 py-5 first:pt-0 last:pb-0">
      <h3 className="font-heading text-lg font-semibold break-words">
        {name}
        {you && <span className="font-sans text-base font-normal text-muted-foreground"> (you)</span>}
      </h3>
      {/* What's in the boxes isn't repeated above them. */}
      {(!open || (you ? note : own)) && <StandupToRead standup={{ note: open && !you ? null : note, own: open && you ? null : own }} name={you ? null : name} />}
      {open && <WriteStandup about={you ? "you" : name} saved={savedOf(person)} draft={draft} disabled={saving} onChange={onChange} />}
      {you && !open && !locked && (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onOpen}>
          Write your own version
        </Button>
      )}
      {you && open && note && <p className="text-sm text-muted-foreground">Both stay, and yours is first.</p>}
    </li>
  );
}

/** A note that was taken away, and when it was written. */
type Gone = { member: string; text: StandupText; at: string };

/** Everyone on the team, with boxes for whoever writes the notes, and one button that saves all of them. */
export function TeamNotes({ team, week }: { team: TeamStandup; week: number }) {
  const router = useRouter();
  const [standIn, setStandIn] = useState(false);
  const [opened, setOpened] = useState(false);
  /** Only for the notes that someone changed, by member. */
  const [drafts, setDrafts] = useState<Record<string, StandupDraft>>({});
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState("");
  const { tpm, people, locked, sprint } = team;
  const writes = tpm === null || tpm.you || standIn;
  const others = people.some(({ you }) => !you);

  const changed = people.flatMap((person) => {
    const [draft, saved] = [stillTyped(drafts[person.member], person), savedOf(person)];
    return draft && !draft.saved && !sameText(draft.text, textOf(saved)) ? [{ member: person.member, draft, newer: draft.seen !== (saved?.at ?? null) }] : [];
  });
  const ready = changed.filter(({ newer }) => !newer);
  // One that's done with goes, so it isn't there again when a teammate changes the note later. Not one that Undo couldn't put back, while the page still has that note.
  const over = people
    .filter((person) => {
      const draft = drafts[person.member];
      return draft && stillTyped(draft, person) === null && (draft.gone === undefined || draft.gone !== savedOf(person)?.at);
    })
    .map(({ member }) => member);
  if (over.length > 0) setDrafts(Object.fromEntries(Object.entries(drafts).filter(([member]) => !over.includes(member))));
  useAskBeforeLeaving(() => saving || changed.length > 0, "Your notes aren't saved yet, and leaving loses them. Leave anyway?");

  const put = (member: string, draft: StandupDraft | null) =>
    setDrafts((now) => {
      const { [member]: _, ...rest } = now;
      return draft ? { ...rest, [member]: draft } : rest;
    });

  /** Undo is in a toast, so it can be pressed while something else is on its way. It waits then. */
  const turn = useRef(Promise.resolve());
  const inTurn = (work: () => Promise<void>) => {
    turn.current = turn.current.then(work);
  };

  async function save() {
    setSaving(true);
    setSaid("");
    let done = 0;
    let reach = true;
    const gone: Gone[] = [];
    // One after the other, because each waits for the team's lock.
    for (const { member, draft } of ready) {
      const { problem, reached } = await send({ teamId: team.id, week, member, ...draft.text, seen: draft.seen, standIn });
      reach &&= reached;
      const before = people.find((person) => person.member === member);
      const old = before ? savedOf(before) : null;
      if (problem === null) done++;
      if (problem === null && old && isEmptyStandup(draft.text)) gone.push({ member, text: textOf(old), at: old.at });
      put(member, problem === null ? { ...draft, problem: undefined, saved: true } : { ...draft, problem });
    }
    if (done > 0) setSaid(done === 1 ? "The note is saved." : `${done} notes are saved.`);
    setSaving(false);
    if (gone.length > 0) toast.success(gone.length === 1 ? "The note is gone" : `${gone.length} notes are gone`, { action: { label: "Undo", onClick: () => inTurn(() => putBack(gone)) } });
    if (reach) router.refresh();
  }

  /** Puts back the words of notes that were taken away. What doesn't go back is in its boxes, to save again, unless they typed something else there since. */
  async function putBack(gone: Gone[]) {
    setSaving(true);
    setSaid("");
    let failed = 0;
    let reach = true;
    for (const { member, text, at } of gone) {
      const { problem, reached } = await send({ teamId: team.id, week, member, ...text, seen: null, standIn });
      reach &&= reached;
      if (problem !== null) failed++;
      const back: StandupDraft = problem === null ? { text, seen: null, saved: true } : { text, seen: null, problem, gone: at };
      setDrafts((now) => (now[member] && !now[member].saved ? now : { ...now, [member]: back }));
    }
    if (failed === 0) setSaid(gone.length === 1 ? "The note is back." : "The notes are back.");
    setSaving(false);
    if (reach) router.refresh();
  }

  return (
    <form
      aria-label={`Standup notes of ${team.name}`}
      className="grid gap-4"
      data-unsaved={changed.length > 0 ? "" : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        inTurn(save);
      }}
    >
      {locked && <p>This sprint is finished, so its notes can&apos;t change. CTP staff can open it again.</p>}
      {locked && changed.length > 0 && <p role="alert" className="font-medium">What you typed isn&apos;t saved, and it can&apos;t be anymore. Copy it from here if you need it.</p>}
      {others && !locked && (
        <div className="grid gap-2">
          <p>
            {tpm === null ? `Nobody is TPM ${sprint === 0 ? "before Sprint 1" : `in Sprint ${sprint}`}, so anyone on the team can write these.` : tpm.you ? `You're the TPM in Sprint ${sprint}, so you write these.` : standIn ? `You're writing for ${tpm.name}. Your name is next to what you write.` : `${tpm.name} is the TPM in Sprint ${sprint} and writes these.`}{" "}
            Keep it about the work, and leave out why someone isn&apos;t there.
          </p>
          {!writes && (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setStandIn(true)}>
              The TPM isn&apos;t here, I&apos;ll write them
            </Button>
          )}
        </div>
      )}
      <ul className="divide-y divide-border">
        {people.map((person) => (
          <Person key={person.member} person={person} locked={locked} writes={writes} draft={stillTyped(drafts[person.member], person)} saving={saving || locked} opened={opened} onOpen={() => setOpened(true)} onChange={(draft) => put(person.member, draft)} />
        ))}
      </ul>
      {locked && changed.length > 0 && (
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setDrafts({})}>
          Drop what I typed
        </Button>
      )}
      {!locked && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button type="submit" disabled={ready.length === 0 || saving}>
            {saving ? "Saving…" : writes && others ? "Save all notes" : "Save your note"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {changed.length > 0 && !saving ? `${changed.length === 1 ? "1 note isn't" : `${changed.length} notes aren't`} saved yet.` : said}
          </p>
        </div>
      )}
    </form>
  );
}
