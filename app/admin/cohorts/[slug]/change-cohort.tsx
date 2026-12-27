"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { CohortPage, CohortPartner, CohortPerson } from "@/lib/cohorts/service";

import { sendCohortChange } from "../send";

type Cohort = Pick<CohortPage, "id" | "name">;

const WORDS = {
  member: { label: "Add someone", placeholder: "A fellow, an alum or a mentor", noMatch: "Nobody with an account fits. Invite them instead.", nobody: "Everyone with an account is in this cohort." },
  partner: { label: "Add an EPL partner", placeholder: "Their name", noMatch: "No EPL partner with an account fits.", nobody: "There's no other EPL partner to add." },
};
/** Two people can have one name, so the email is part of what's picked. */
const optionOf = ({ name, email }: CohortPerson) => (name === email ? email : `${name}, ${email}`);

/** Puts someone who has an account in the cohort, or an EPL partner with it. */
export function AddToCohort({ cohort, what, people }: { cohort: Cohort; what: "member" | "partner"; people: CohortPerson[] }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const words = WORDS[what];
  const person = people.find((each) => optionOf(each) === typed);
  if (people.length === 0) return <p className="text-sm text-muted-foreground">{words.nobody}</p>;

  async function add() {
    if (!person) return;
    setBusy(true);
    const change = { cohortId: cohort.id, userId: person.id };
    const sent = await (what === "member" ? sendCohortChange("/members", { ...change, member: true }, `${person.name} is in ${cohort.name} now`) : sendCohortChange("/partners", { ...change, partner: true }, `${person.name} works with ${cohort.name} now`));
    setBusy(false);
    if (sent.ok) setTyped("");
    if (sent.ok || sent.stale) router.refresh();
  }

  return (
    <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
      <div className="grid w-full gap-2 sm:w-96">
        <span aria-hidden="true" className="text-sm font-medium">{words.label}</span>
        <Combobox label={words.label} value={typed} options={people.map((each) => ({ value: optionOf(each) }))} onChange={setTyped} noMatch={words.noMatch} placeholder={words.placeholder} readOnly={busy} />
      </div>
      <Button onClick={() => void add()} disabled={busy || !person}>{busy ? "Adding..." : "Add"}<span className="sr-only"> {what === "member" ? "to the cohort" : "this partner"}</span></Button>
    </div>
  );
}

function Remove({ name, title, body, onRemove }: { name: string; title: string; body: ReactNode; onRemove: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">Remove<span className="sr-only"> {name}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Keep</Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const close = await onRemove();
              setBusy(false);
              if (close) setOpen(false);
            }}
          >
            {busy ? "Removing..." : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveMember({ cohort, member }: { cohort: Cohort; member: CohortPerson }) {
  const router = useRouter();
  return (
    <Remove
      name={member.name}
      title={`Take ${member.name} out of ${cohort.name}?`}
      body="This is for someone who was added by mistake. Their account, their role and their router keys stay as they are."
      onRemove={async () => {
        const sent = await sendCohortChange("/members", { cohortId: cohort.id, userId: member.id, member: false }, `${member.name} isn't in ${cohort.name} anymore`);
        if (sent.ok) router.refresh();
        return sent.ok;
      }}
    />
  );
}

export function RemovePartner({ cohort, partner }: { cohort: Cohort; partner: CohortPartner }) {
  const router = useRouter();
  const { name, keys } = partner;
  return (
    <Remove
      name={name}
      title={`${name} doesn't work with ${cohort.name} anymore?`}
      body={`They stop seeing the names of its fellows.${keys === 0 ? "" : ` ${keys === 1 ? "One key" : `${keys} keys`} of its fellows still ${keys === 1 ? "uses" : "use"} an account they pay for, and ${keys === 1 ? "keeps" : "keep"} doing so. You can change that on the Model accounts page.`}`}
      onRemove={async () => {
        const sent = await sendCohortChange("/partners", { cohortId: cohort.id, userId: partner.id, partner: false }, `${name} doesn't work with ${cohort.name} anymore`);
        if (sent.ok) router.refresh();
        return sent.ok;
      }}
    />
  );
}
