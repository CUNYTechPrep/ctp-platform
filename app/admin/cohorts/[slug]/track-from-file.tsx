"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CohortMember, CohortPage } from "@/lib/cohorts/service";
import { readTrackFile, type TrackFile } from "@/lib/cohorts/track-file";
import { CSV_MAX_BYTES } from "@/lib/invitations/csv";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";
import { TERM_LABELS, type TermName } from "@/lib/semesters";

import { sendCohortChange } from "../send";

const fellows = (count: number) => (count === 1 ? "1 fellow" : `${count} fellows`);

/** Sets the track of everyone without one from a CSV file. It's read here, and shows what it would do first. */
export function TrackFromFile({ cohort, term, members, mine }: { cohort: Pick<CohortPage, "id" | "name">; term: TermName; members: CohortMember[]; /** The tracks they may put someone in. */ mine: TrackName[] }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<TrackFile | { error: string } | null>(null);
  const file = found && !("error" in found) ? found : null;
  const total = file ? mine.reduce((sum, track) => sum + file.tracks[track].length, 0) : 0;

  async function read({ target }: ChangeEvent<HTMLInputElement>) {
    const picked = target.files?.[0];
    setFound(null);
    if (!picked) return;
    const answer = picked.size > CSV_MAX_BYTES ? { error: "This file is over 1 MB. Save only the email and the track, and try again." } : readTrackFile(await picked.text(), members, mine);
    // They chose another file while this one was being read.
    if (target.files?.[0] === picked) setFound(answer);
  }

  async function save() {
    if (!file) return;
    setBusy(true);
    let done = true;
    for (const track of mine) {
      const userIds = file.tracks[track];
      // One track at a time, and it stops at one that didn't work. What was saved by then isn't on the list anymore.
      if (done && userIds.length > 0) done = (await sendCohortChange("/track", { cohortId: cohort.id, term, userIds, from: null, to: track }, `Put ${fellows(userIds.length)} in ${TRACK_LABELS[track]}`)).ok;
    }
    setBusy(false);
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setFound(null);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Use a CSV file</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set {TERM_LABELS[term].toLowerCase()} tracks from a CSV file</DialogTitle>
          <DialogDescription>It needs a column called Email and one called Track, with Web dev or Data science. Whoever has a track already keeps it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-file`}>CSV file</Label>
          <Input id={`${id}-file`} type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => void read(event)} />
        </div>
        <div role="status" className="grid gap-3 text-sm">
          {found && "error" in found && <p>{found.error}</p>}
          {file && (
            <ul className="grid gap-1">
              {mine.map((track) => (
                <li key={track}>
                  <span className="font-medium">{TRACK_LABELS[track]}:</span> {fellows(file.tracks[track].length)}
                </li>
              ))}
            </ul>
          )}
          {file && file.skipped.length > 0 && (
            <div className="grid gap-1">
              <p id={`${id}-skipped`} className="font-medium">Lines that change nothing ({file.skipped.length})</p>
              <ul aria-labelledby={`${id}-skipped`} tabIndex={0} className="max-h-40 overflow-y-auto rounded-lg border border-border px-3 py-2">
                {file.skipped.map(({ line, text, why }) => (
                  <li key={line} className="break-words">Line {line}, {text}: {why}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button disabled={busy || total === 0} onClick={() => void save()}>{busy ? "Saving..." : total === 0 ? "Set tracks" : `Set the track of ${fellows(total)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
