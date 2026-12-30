"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { withoutTrack, withTrack } from "@/lib/admin/staff-access";
import type { StaffPerson } from "@/lib/admin/staff-service";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";

import { saveStaffAccess } from "../../people/save-staff-access";

const accessOf = ({ staffRoles, extraPermissions }: StaffPerson) => ({ staffRoles, extraPermissions });

export function AddTrackStaff({ track, people }: { track: TrackName; people: StaffPerson[] }) {
  const router = useRouter();
  const field = useId();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const person = people.find(({ id }) => id === picked);

  async function add() {
    if (!person) return;
    toast.clearError();
    setBusy(true);
    const done = await saveStaffAccess({ userId: person.id, from: accessOf(person), to: withTrack(person, track), note: why }, `${person.name} is ${TRACK_LABELS[track].toLowerCase()} staff now`);
    setBusy(false);
    if (!done) return;
    setPicked("");
    setWhy("");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex w-full flex-col gap-2 sm:w-80">
        <Label htmlFor={field}>Someone on staff</Label>
        <Select value={picked} onValueChange={setPicked} disabled={busy}>
          <SelectTrigger id={field} className="w-full">
            <SelectValue placeholder="Choose who to add" />
          </SelectTrigger>
          <SelectContent>
            {people.map(({ id, name, email }) => (
              <SelectItem key={id} value={id}>{name} ({email})</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {person && (
        <div className="w-full max-w-prose">
          <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
        </div>
      )}
      <Button onClick={() => void add()} disabled={busy || !person || !saysWhy(why)}>{busy ? "Adding..." : "Add"}</Button>
    </div>
  );
}

export function RemoveTrackStaff({ track, person, isSelf }: { track: TrackName; person: StaffPerson; isSelf: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const name = TRACK_LABELS[track].toLowerCase();

  async function remove() {
    toast.clearError();
    setBusy(true);
    const done = await saveStaffAccess({ userId: person.id, from: accessOf(person), to: withoutTrack(person, track), note: why }, `${person.name} isn't ${name} staff anymore`);
    setBusy(false);
    if (!done) return;
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return;
      if (next) setWhy("");
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Remove<span className="sr-only"> {person.name}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {isSelf ? "yourself" : person.name} from {name} staff?</DialogTitle>
          <DialogDescription>{isSelf ? "You stay on staff, but someone else has to add you back here." : "They stay on staff, with their other staff roles."}</DialogDescription>
        </DialogHeader>
        <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Keep</Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={busy || !saysWhy(why)}>{busy ? "Removing..." : "Remove"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
