"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import type { CohortPerson } from "@/lib/cohorts/service";

import { sendTeamChange } from "../../send";

type Team = { id: string; name: string };
/** Two people can have one name, so the email is part of what's picked. */
const optionOf = ({ name, email }: CohortPerson) => (name === email ? email : `${name}, ${email}`);

/** Puts a fellow of the team's track on it. */
export function AddToTeam({ team, people }: { team: Team; people: CohortPerson[] }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const person = people.find((each) => optionOf(each) === typed);
  if (people.length === 0) return <p className="text-sm text-muted-foreground">There&apos;s nobody else in this track to add.</p>;

  async function add() {
    if (!person) return;
    setBusy(true);
    const sent = await sendTeamChange("/members", { teamId: team.id, userId: person.id, member: true }, `${person.name} is on ${team.name} now`);
    setBusy(false);
    if (sent.ok) setTyped("");
    if (sent.ok || sent.stale) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid min-w-0 flex-1 basis-56 gap-2">
        <span aria-hidden="true" className="text-sm font-medium">Add a fellow</span>
        <Combobox label={`Add a fellow to ${team.name}`} value={typed} options={people.map((each) => ({ value: optionOf(each) }))} onChange={setTyped} noMatch="Nobody in this track of the cohort fits." placeholder="Their name" readOnly={busy} />
      </div>
      <Button variant="outline" onClick={() => void add()} disabled={busy || !person}>{busy ? "Adding..." : "Add"}<span className="sr-only"> to {team.name}</span></Button>
    </div>
  );
}

/** Asks first, with both names. */
export function TakeOffTeam({ team, person }: { team: Team; person: CohortPerson }) {
  const router = useRouter();
  return (
    <AskFirst
      doIt="Take off"
      doing="Taking off..."
      name={person.name}
      title={`Take ${person.name} off ${team.name}?`}
      body={<p>They don&apos;t see the team on their dashboard anymore. The team&apos;s page keeps the dates they were on it, and you can add them again.</p>}
      onYes={async () => {
        const sent = await sendTeamChange("/members", { teamId: team.id, userId: person.id, member: false }, `${person.name} isn't on ${team.name} anymore`);
        if (sent.ok || sent.stale) router.refresh();
        return sent.ok;
      }}
    />
  );
}
