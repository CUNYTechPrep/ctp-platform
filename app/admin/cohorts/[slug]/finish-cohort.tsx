"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closingWords, saysToClose } from "@/lib/cohorts/cohorts";
import type { Closing, ClosingKey } from "@/lib/cohorts/close";
import type { CohortPage, NotFinishing } from "@/lib/cohorts/service";

import { keysIn, sendCohortChange, someKeys } from "../send";

const WHY: Record<Exclude<NotFinishing, "alum">, string> = { dropped: "They were dropped", "other-cohort": "They're a fellow in another cohort now", "admins-only": "Only an Admin can change their account" };
const STILL = "they're also staff, a TA, or a fellow somewhere else";

/** Makes the fellows alumni and pauses their keys. Staff look over both lists first, and can leave people out. */
export function FinishCohort({ cohort: { id, name, endsOn, canFinish, members }, closing }: { cohort: Pick<CohortPage, "id" | "name" | "endsOn" | "canFinish" | "members">; closing: Closing }) {
  const router = useRouter();
  const field = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [words, setWords] = useState("");
  const ready = members.filter(({ notFinishing }) => notFinishing === null);
  const staying = members.flatMap(({ notFinishing, ...member }) => (notFinishing === null || notFinishing === "alum" ? [] : [{ ...member, why: WHY[notFinishing] }]));
  const picked = ready.filter((member) => !left.has(member.id));
  const count = `${picked.length} ${picked.length === 1 ? "fellow" : "fellows"}`;
  // A fellow who isn't becoming an alum now keeps their keys. A team's key is always in the list.
  const keys = closing.keys.filter((key) => key.userId === null || !key.fellow || picked.some((member) => member.id === key.userId));
  const pausing = keys.filter(({ stays }) => stays === null);
  const on = keys.filter(({ stays }) => stays !== null);
  const alumniKeys = closing.keys.filter(({ fellow, stays }) => !fellow && stays === null);
  const unsure = closing.router !== "ok" && pausing.length > 0;

  if (!canFinish) return <p className="text-muted-foreground">{endsOn ? "You can do this from the last day on." : "Set the last day first, under Edit."}</p>;
  if (ready.length === 0 && alumniKeys.length === 0) return <p className="text-muted-foreground">{staying.length > 0 ? `Nobody can become an alum here right now. ${[...new Set(staying.map(({ why }) => why))].join(". ")}.` : "It has no fellows who could become alumni."}</p>;

  async function finish() {
    setBusy(true);
    const sent = await sendCohortChange("/finish", { cohortId: id, userIds: picked.map((member) => member.id), keys: pausing.map(({ routerId }) => routerId), words }, (body) => {
      const { keys: paused } = keysIn(body);
      const made = picked.length > 0 ? `${count} of ${name} ${picked.length === 1 ? "is an alum" : "are alumni"} now` : null;
      return [made, paused > 0 ? `${someKeys(paused)} ${paused === 1 ? "is" : "are"} paused` : null].filter(Boolean).join(", and ") || "Saved";
    });
    setBusy(false);
    if (sent.ok) setOpen(false);
    if (sent.ok || sent.stale) router.refresh();
  }

  return (
    <div className="flex items-center gap-1">
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setLeft(new Set());
          setWords("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button className="justify-self-start">{ready.length > 0 ? "Make its fellows alumni" : "Pause the keys of its alumni"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ready.length > 0 ? `Make the fellows of ${name} alumni?` : `Pause the keys of the alumni of ${name}?`}</DialogTitle>
          <DialogDescription>{ready.length > 0 ? "Take away the tick for anyone who should stay a fellow. They keep their keys, too." : "Its fellows are alumni already, and these router keys still work."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          {ready.length > 0 && (
            <>
              <ul className="list-disc pl-5">
                <li>They keep their account, profile and badges. They can also sign in with an email link from now on.</li>
                <li>They can&apos;t open homework anymore, unless they&apos;re a TA in a cohort that&apos;s going on.</li>
                <li>Their router keys are paused, except the ones of a team.</li>
              </ul>
              <ul aria-label="Fellows" className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {ready.map((member) => (
                  <li key={member.id} className="flex items-center gap-3 px-3 py-2">
                    <Checkbox
                      id={`${field}-${member.id}`}
                      checked={!left.has(member.id)}
                      disabled={busy}
                      onCheckedChange={(on) =>
                        setLeft((now) => {
                          const next = new Set(now);
                          if (on === true) next.delete(member.id);
                          else next.add(member.id);
                          return next;
                        })
                      }
                    />
                    <Label htmlFor={`${field}-${member.id}`} className="min-w-0 font-normal break-words">{member.name}</Label>
                  </li>
                ))}
              </ul>
            </>
          )}
          {unsure && <p role="status" className="font-medium">{closing.router === "off" ? "The classroom router isn't set up here, so the keys can't be paused and this can't be done." : "The classroom router didn't answer, so the keys can't be paused now. Reload the page in a minute."}</p>}
          <Keys title="These router keys are paused" keys={pausing} empty="No router key is paused." />
          {pausing.length > 0 && <p className="text-muted-foreground">Does a team&apos;s project use one of these? Close this and give the key to the team first, on the Keys page under AI. The staff who manage that fellow&apos;s keys can do that.</p>}
          {on.length > 0 && <Keys title="These keep working" keys={on} />}
          {staying.length > 0 && (
            <div>
              <p className="font-medium">These people stay as they are</p>
              <ul className="list-disc pl-5">
                {staying.map((member) => (
                  <li key={member.id}>{member.name}: {member.why}</li>
                ))}
              </ul>
            </div>
          )}
          {!unsure && (
            <div className="grid gap-2">
              <Label htmlFor={`${field}-words`} className="font-normal"><span>To go on, type <strong className="font-semibold select-all">{closingWords(name)}</strong></span></Label>
              <Input id={`${field}-words`} value={words} disabled={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setWords(event.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void finish()} disabled={busy || unsure || !saysToClose(words, name) || picked.length + pausing.length === 0}>{busy ? "Saving..." : picked.length > 0 ? `Make ${count} alumni` : `Pause ${someKeys(pausing.length)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
      <HelpIcon about="finishing a cohort" />
    </div>
  );
}

function Keys({ title, keys, empty }: { title: string; keys: ClosingKey[]; empty?: string }) {
  const id = useId();
  if (keys.length === 0) return empty ? <p>{empty}</p> : null;
  return (
    <div className="grid gap-2">
      <p id={id} className="font-medium">{title} ({keys.length})</p>
      <ul aria-labelledby={id} tabIndex={0} className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {keys.map(({ routerId, userId, name, owner, kind, stays }) => (
          <li key={routerId} className="px-3 py-2 break-words">
            {userId === null ? `The team ${owner}` : owner} <span className="text-muted-foreground">{kind === "CODE" ? "Coding" : "Models"} key {name}{stays === "still" && `, ${STILL}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
