"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { CohortMember, CohortPage, CohortPartner, CohortPerson } from "@/lib/cohorts/service";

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

/** Asks first. It says what happens, and closes when it did. */
function Ask({ name, title, body, doIt, doing, keep = "Keep", quiet = false, onYes }: { name: string; title: string; body: ReactNode; /** Like "Remove". */ doIt: string; doing: string; keep?: string; /** Takes nothing away. */ quiet?: boolean; onYes: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">{doIt}<span className="sr-only"> {name}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="grid gap-3">{body}</div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{keep}</Button>
          <Button
            variant={quiet ? "default" : "destructive"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const close = await onYes();
              setBusy(false);
              if (close) setOpen(false);
            }}
          >
            {busy ? doing : doIt}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveMember({ cohort, member }: { cohort: Cohort; member: CohortPerson }) {
  const router = useRouter();
  return (
    <Ask
      doIt="Remove"
      doing="Removing..."
      name={member.name}
      title={`Take ${member.name} out of ${cohort.name}?`}
      body={<p>This is for someone who was added by mistake. If they stop with CTP, press Drop instead. Their account, their role and their router keys stay as they are.</p>}
      onYes={async () => {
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
    <Ask
      doIt="Remove"
      doing="Removing..."
      name={name}
      title={`${name} doesn't work with ${cohort.name} anymore?`}
      body={<p>{`They stop seeing the names of its fellows.${keys === 0 ? "" : ` ${keys === 1 ? "One key" : `${keys} keys`} of its fellows still ${keys === 1 ? "uses" : "use"} an account they pay for, and ${keys === 1 ? "keeps" : "keep"} doing so. You can change that on the Model accounts page.`}`}</p>}
      onYes={async () => {
        const sent = await sendCohortChange("/partners", { cohortId: cohort.id, userId: partner.id, partner: false }, `${name} doesn't work with ${cohort.name} anymore`);
        if (sent.ok) router.refresh();
        return sent.ok;
      }}
    />
  );
}

/** What the drop route answers. */
const keysIn = (body: unknown) => {
  const { keys = 0, stillPaused = 0, kept = 0 } = (body ?? {}) as { keys?: number; stillPaused?: number; kept?: number };
  return { keys, stillPaused, kept };
};
const some = (keys: number) => (keys === 1 ? "one router key" : `${keys} router keys`);

export function DropMember({ cohort, member }: { cohort: Cohort; member: CohortMember }) {
  const router = useRouter();
  const { name, keys, keepsKeys, teamKeys } = member;
  return (
    <Ask
      name={name}
      doIt="Drop"
      doing="Dropping..."
      title={`Drop ${name} from ${cohort.name}?`}
      body={
        <>
          <ul className="list-disc pl-5">
            <li>{keepsKeys ? (keys === 0 ? "They have no router key, and can still get one, because they're also staff, a TA, or a fellow in another cohort." : `Their router ${keys === 1 ? "key keeps" : "keys keep"} working, because they're also staff, a TA, or a fellow in another cohort.`) : keys === 0 ? "They have no router key, and can't get one." : `Their router ${keys === 1 ? "key is" : "keys are"} paused.`}</li>
            {teamKeys.length > 0 && <li>{`The key of the team ${new Intl.ListFormat("en").format(teamKeys)} is in their name, and stays on for its project. If they shouldn't use it anymore, make the team a new one first, then turn this one off.`}</li>}
            <li>Only CTP staff can open their profile, and they aren&apos;t in the directory.</li>
            <li>They can&apos;t do homework or use Claude&apos;s help anymore.</li>
            <li>They can still sign in and read what they turned in.</li>
          </ul>
          <p>If they&apos;re also something else, like a TA or an alum, they keep what that gives them. You can undo this.</p>
        </>
      }
      onYes={async () => {
        const sent = await sendCohortChange("/drop", { cohortId: cohort.id, userId: member.id, drop: true }, (body) => {
          const { keys: paused, kept } = keysIn(body);
          return `${name} was dropped${paused > 0 ? `, and ${some(paused)} paused` : kept > 0 ? `. Their router ${kept === 1 ? "key wasn't" : "keys weren't"} paused` : ""}`;
        });
        if (sent.ok || sent.stale) router.refresh();
        return sent.ok;
      }}
    />
  );
}

export function UndoDrop({ cohort, member }: { cohort: Cohort; member: CohortMember }) {
  const router = useRouter();
  const { name } = member;
  return (
    <Ask
      name={name}
      doIt="Undo drop"
      doing="Undoing..."
      keep="Cancel"
      quiet
      title={`Bring ${name} back into ${cohort.name}?`}
      body={<p>They get back their track, their homework and the profile they had. Router keys that the drop paused work again. Other paused keys stay paused.</p>}
      onYes={async () => {
        const sent = await sendCohortChange("/drop", { cohortId: cohort.id, userId: member.id, drop: false }, (body) => {
          const { stillPaused } = keysIn(body);
          return `${name} is back${stillPaused > 0 ? `, but ${some(stillPaused)} ${stillPaused === 1 ? "is" : "are"} still paused. Resume ${stillPaused === 1 ? "it" : "them"} on the Keys page` : ""}`;
        });
        if (sent.ok || sent.stale) router.refresh();
        return sent.ok;
      }}
    />
  );
}
