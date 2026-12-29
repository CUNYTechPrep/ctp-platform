"use client";

import { useState } from "react";

import { StandupToRead } from "@/components/standup/standup-to-read";
import { WriteStandup } from "@/components/standup/write-standup";
import { Button } from "@/components/ui/button";
import type { StandupPerson, TeamStandup } from "@/lib/standup/service";

function Person({ team, week, person, writes, standIn }: { team: TeamStandup; week: number; person: StandupPerson; writes: boolean; standIn: boolean }) {
  const { member, name, you, note, own } = person;
  const [asked, setAsked] = useState(false);
  // Your own box is open when nothing is there yet, or when you want to say it differently.
  const open = team.locked ? false : you ? own !== null || note === null || asked : writes;
  const saved = you ? own : note;
  return (
    <li className="grid gap-3 py-5 first:pt-0 last:pb-0">
      <h3 className="font-heading text-lg font-semibold break-words">
        {name}
        {you && <span className="font-sans text-base font-normal text-muted-foreground"> (you)</span>}
      </h3>
      {/* What's in the boxes isn't repeated above them. */}
      {(!open || (you ? note : own)) && <StandupToRead standup={{ note: open && !you ? null : note, own: open && you ? null : own }} name={name} />}
      {open && <WriteStandup key={saved?.at ?? "new"} teamId={team.id} week={week} member={member} about={you ? "you" : name} saved={saved} standIn={standIn} />}
      {you && !open && !team.locked && (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setAsked(true)}>
          Write your own version
        </Button>
      )}
      {you && open && note && <p className="text-sm text-muted-foreground">Both stay, and yours is first.</p>}
    </li>
  );
}

/** Everyone on the team, with boxes for whoever writes the notes. */
export function TeamNotes({ team, week }: { team: TeamStandup; week: number }) {
  const [standIn, setStandIn] = useState(false);
  const { tpm, people } = team;
  const writes = tpm === null || tpm.you || standIn;
  const others = people.some(({ you }) => !you);
  return (
    <>
      {team.locked && <p>This sprint is closed, so its notes can&apos;t change. CTP staff can open it again.</p>}
      {others && !team.locked && (
        <div className="grid gap-2">
          <p>
            {tpm === null ? "Nobody is TPM this sprint, so anyone on the team can write these." : tpm.you ? "You're the TPM this sprint, so you write these." : standIn ? `You're writing for ${tpm.name}. Your name is next to what you write.` : `${tpm.name} is the TPM this sprint and writes these.`}{" "}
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
          <Person key={person.member} team={team} week={week} person={person} writes={writes} standIn={standIn} />
        ))}
      </ul>
    </>
  );
}
