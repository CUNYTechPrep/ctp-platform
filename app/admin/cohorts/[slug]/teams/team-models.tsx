"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { ABOUT_MODELS, GiveModels, listsOf, type ModelChanges } from "@/app/admin/give-models";
import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import type { BatchPlan } from "@/lib/admin/batch-words";
import { changesSomething, PICK_MODELS, TEAM_MODELS } from "@/lib/ai/models";

const URL = "/api/admin/teams/models";
type Listed = { id: string; name: string };
type Answer = { ok: boolean; message: string | null; people: BatchPlan[] };

async function send(body: unknown, check: boolean): Promise<Answer> {
  try {
    const response = await fetch(check ? `${URL}?check=1` : URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { message?: string; people?: BatchPlan[] } | null;
    if (response.ok && answer?.people) return { ok: true, message: null, people: answer.people };
    return { ok: false, message: answer?.message ?? "We couldn't tell if that worked. Reload the page to see how it is now.", people: answer?.people ?? [] };
  } catch {
    return { ok: false, message: "We couldn't tell if that worked. Check your connection, then reload the page.", people: [] };
  }
}

/** Changes what one or more teams may make a key for. It opens with this team ticked. */
export function TeamModels({ team, teams }: { team: Listed; /** All the ones whose keys the reader handles, with this one. */ teams: Listed[] }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState([team.id]);
  const [changes, setChanges] = useState<ModelChanges>({});
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [stays, setStays] = useState<BatchPlan[]>([]);
  const lists = listsOf(changes);

  async function save() {
    setBusy(true);
    setProblem(null);
    setStays([]);
    // It asks first, so nothing changes for some of them when the router can't do it.
    const looked = await send({ teams: picked, ...lists, note }, true);
    const answer = looked.ok ? await send({ teams: picked, ...lists, note }, false) : looked;
    setBusy(false);
    const not = answer.people.filter(({ skip }) => skip !== null);
    const done = answer.people.length - not.length;
    if (answer.ok && not.length === 0 && done > 0) {
      setOpen(false);
      toast.success(done === 1 ? "The models of 1 team changed" : `The models of ${done} teams changed`);
    } else {
      setProblem(answer.message ?? (done > 0 ? `Changed ${done} of ${answer.people.length} teams.` : "Nothing changed."));
      setStays(not);
    }
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setPicked([team.id]);
        setChanges({});
        setNote("");
        setProblem(null);
        setStays([]);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">Change models<span className="sr-only"> of {team.name}</span></Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Change which models a team may use</DialogTitle>
          <DialogDescription>{ABOUT_MODELS}</DialogDescription>
        </DialogHeader>
        <GiveModels models={TEAM_MODELS} changes={changes} onChange={setChanges} disabled={busy} />
        {teams.length > 1 && (
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="mb-2 text-sm font-medium">For these teams</legend>
            {teams.map((one) => (
              <div key={one.id} className="flex items-center gap-2">
                <Checkbox id={`${id}-${one.id}`} checked={picked.includes(one.id)} disabled={busy} onCheckedChange={(on) => setPicked((now) => (on === true ? [...now, one.id] : now.filter((each) => each !== one.id)))} />
                <Label htmlFor={`${id}-${one.id}`} className="font-normal">{one.name}</Label>
              </div>
            ))}
          </fieldset>
        )}
        <WhyBox value={note} onChange={setNote} disabled={busy} />
        {problem && (
          <div role="alert" className="grid gap-1 text-sm">
            <p className="font-medium">{problem}</p>
            {stays.length > 0 && <ul className="grid gap-1">{stays.map(({ id: which, name, skip }) => <li key={which}>{name}: {skip}</li>)}</ul>}
          </div>
        )}
        {!changesSomething(lists) && <p className="text-sm text-muted-foreground">{PICK_MODELS}</p>}
        <DialogFooter>
          <Button type="button" onClick={() => void save()} disabled={busy || picked.length === 0 || !changesSomething(lists)}>{busy ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
