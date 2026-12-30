"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { isTeam, TEAM_WITHOUT_PROJECT, type KeyHolder } from "@/lib/ai/key-owner";
import { beyond, modelsInWords } from "@/lib/ai/models";
import type { KeyKind } from "@/lib/ai/router-keys";

import { closeListFirst, EnvironmentBox, NOBODY, OwnerBox, ownerIn, ownerText } from "./owner-box";

/** Says who owns a key: a person, a team or nobody. Only a key for the models can be a team's. */
export function ChooseWho({ routerId, keyName, kind, can, who, people }: { routerId: string; keyName: string; kind: KeyKind; /** What it works for, when the router said. */ can?: readonly string[]; who: KeyHolder | null; /** And teams. */ people: KeyHolder[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const before = who ? ownerText(who) : NOBODY;
  const [text, setText] = useState(before);
  const [busy, setBusy] = useState(false);
  const usedFor = who?.environments?.[routerId] ?? null;
  const [environment, setEnvironment] = useState(usedFor);

  // Whoever has it now can be an alum by now.
  const listed = people.filter((owner) => (owner.as !== null && !(kind === "CODE" && isTeam(owner))) || owner.id === who?.id);
  const picked = ownerIn(listed, text);
  const team = picked && isTeam(picked) ? picked : null;
  // The key it has can still go to its other site.
  const refused = team?.noProject === true && team.id !== who?.id;
  // From the server when it knew better than this page.
  const [said, setSaid] = useState<{ owner: string; models: readonly string[] } | null>(null);
  const more = !picked || picked.id === who?.id ? [] : said?.owner === picked.id ? said.models : picked.may ? beyond(can, picked.may) : [];

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/router-keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ routerId, kind, userId: team ? null : (picked?.id ?? null), told: more, ...(team ? { team: { id: team.id, environment } } : {}) }) });
      if (response.ok) {
        toast.success("Saved");
        setOpen(false);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string; beyond?: string[] } | null;
        if (picked && body?.beyond?.length) setSaid({ owner: picked.id, models: body.beyond });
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
          setSaid(null);
          setEnvironment(usedFor);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {who ? "Change" : "Choose who"}
          <span className="sr-only">{who ? " who" : ""} owns key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1" onEscapeKeyDown={closeListFirst}>
        <DialogHeader>
          <DialogTitle>Who owns key {keyName}?</DialogTitle>
          <DialogDescription>{kind === "CODE" ? "A fellow sees what it used on their dashboard." : "It only says whose it is. The key itself doesn't change. What it used counts for whoever owns it now."}</DialogDescription>
        </DialogHeader>
        <OwnerBox owners={listed} text={text} onText={setText} nobody busy={busy} />
        {team && !refused && <EnvironmentBox value={environment} onPick={setEnvironment} busy={busy} />}
        {team && !refused && who && who.id !== team.id && (
          <p className="text-sm">What it used before counts for {team.name} from now on, and everyone on the team sees what it used this month. The audit log still says that {who.name} had it until now.</p>
        )}
        <div role="status">
          {refused && <p className="text-sm">{TEAM_WITHOUT_PROJECT}</p>}
          {picked && !refused && more.length > 0 && (
            <p className="text-sm">
              This key also works for {modelsInWords(more)}, and {picked.name} may not use that now. If you save, they can use it with this key until you take it away {team ? "on the page with the teams of its cohort" : "on People"}.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button onClick={() => void save()} disabled={busy || refused || (text === before && (!team || environment === usedFor)) || (!picked && text !== NOBODY) || (team !== null && environment === null)}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
