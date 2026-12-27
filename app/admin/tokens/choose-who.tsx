"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { KeyHolder, KeyKind } from "@/lib/ai/router-keys";
import type { TeamChoice } from "@/lib/teams/teams";

import { closeListFirst, NOBODY, PersonBox, personIn, personText } from "./person-box";

const NO_TEAM = "none";

/** Says who uses a key, and which team owns it. */
export function ChooseWho({ routerId, keyName, kind, who, people, teams = [], team = null }: { routerId: string; keyName: string; kind: KeyKind; who: KeyHolder | null; people: KeyHolder[]; /** For a key for the models. */ teams?: TeamChoice[]; /** The one that owns it now. */ team?: { id: string; name: string } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const before = who ? personText(who) : NOBODY;
  const [text, setText] = useState(before);
  const [busy, setBusy] = useState(false);
  const field = useId();
  const ownedBy = team?.id ?? NO_TEAM;
  const [picksTeam, setPicksTeam] = useState(ownedBy);
  const choices = team && !teams.some(({ id }) => id === team.id) ? [team, ...teams] : teams;

  // Whoever has it now can be an alum by now, or someone else's fellow on a team they look after.
  const listed = who && !people.some(({ id }) => id === who.id) ? [who, ...people] : people;
  const picked = personIn(listed, text);

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/router-keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ routerId, kind, userId: picked?.id ?? null, ...(picked && picksTeam !== ownedBy ? { teamId: picksTeam === NO_TEAM ? null : picksTeam } : {}) }) });
      if (response.ok) {
        toast.success("Saved");
        setOpen(false);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
      }
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setText(before);
          setPicksTeam(ownedBy);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {who ? "Change" : "Choose who"}
          <span className="sr-only"> uses key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1" onEscapeKeyDown={closeListFirst}>
        <DialogHeader>
          <DialogTitle>Who uses key {keyName}?</DialogTitle>
          <DialogDescription>{kind === "CODE" ? "A fellow sees what it used on their dashboard." : "It only says whose it is. The key itself doesn't change."}</DialogDescription>
        </DialogHeader>
        <PersonBox people={listed.filter((person) => person.as !== null || person.id === who?.id)} text={text} onText={setText} nobody busy={busy} />
        {kind === "MODELS" && choices.length > 0 && (
          <div className="grid min-w-0 gap-2">
            <Label htmlFor={field}>Team that owns it</Label>
            <Select value={picked ? picksTeam : NO_TEAM} onValueChange={setPicksTeam} disabled={busy || !picked}>
              <SelectTrigger id={field} className="w-full" aria-describedby={`${field}-why`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_TEAM}>No team</SelectItem>
                {choices.map(({ id, name, ...more }) => (
                  <SelectItem key={id} value={id}>{"cohort" in more ? `${name}, ${more.cohort}` : name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id={`${field}-why`} className="text-sm text-muted-foreground">For a project that&apos;s hosted somewhere. A team&apos;s key stays on when its person leaves.</p>
          </div>
        )}
        <DialogFooter>
          <Button onClick={() => void save()} disabled={busy || (text === before && (!picked || picksTeam === ownedBy)) || (!picked && text !== NOBODY)}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
