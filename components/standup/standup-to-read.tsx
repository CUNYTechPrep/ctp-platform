import Link from "next/link";

import { More } from "@/components/advancement/card";
import { BOXES, wroteInWords, type Standup, type StandupNote } from "@/lib/standup/notes";
import type { SprintStandups } from "@/lib/standup/service";
import { weeksInWords } from "@/lib/team-badges/board";

function Version({ note, by }: { note: StandupNote; /** Who wrote it. */ by: string }) {
  return (
    <div className="grid gap-1">
      <dl className="grid gap-1">
        {BOXES.filter(({ id }) => note[id]).map(({ id, name }) => (
          <div key={id} className="grid gap-x-3 sm:grid-cols-[6rem_1fr]">
            <dt className="font-medium">{name}</dt>
            <dd className="min-w-0 wrap-anywhere whitespace-pre-wrap">{note[id]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">{wroteInWords(by, note.at)}</p>
    </div>
  );
}

/** What someone said at one standup, and who wrote it down. With two versions, their own is first. */
export function StandupToRead({ standup: { note, own }, name }: { standup: Standup; /** Whose it is. Null on their own page. */ name: string | null }) {
  if (!note && !own) return <p className="text-muted-foreground">Not filled in</p>;
  return (
    <div className="grid gap-3">
      {own && <Version note={own} by={name ?? "You"} />}
      {note && <Version note={note} by={note.by ?? "Someone on the team"} />}
    </div>
  );
}

/** What was said about someone in one sprint. On their own page each week has a way to write about it. */
export const StandupsOfSprint = ({ sprint: { sprint, weeks, notes }, name }: { sprint: SprintStandups; /** Null on their own page. */ name: string | null }) => (
  <section aria-label={sprint === 0 ? "Before Sprint 1" : `Sprint ${sprint}`} className="grid gap-1">
    <h3 className="font-heading text-lg font-semibold">{sprint === 0 ? "Before Sprint 1" : `Sprint ${sprint}, ${weeksInWords(weeks)}`}</h3>
    <ul className="divide-y divide-border">
      {notes.map((standup) => (
        <li key={`${standup.week} ${standup.team}`} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr] sm:gap-4">
          <p>
            <span className="font-semibold">Week {standup.week}</span>
            <span className="block text-sm break-words text-muted-foreground">{standup.team}</span>
          </p>
          <div className="grid min-w-0 content-start gap-1">
            <StandupToRead standup={standup} name={name} />
            {name === null && standup.open && (
              <p className="text-sm">
                <Link href={`/me/team?week=${standup.week}`} className="text-link underline underline-offset-4">
                  {standup.own ? "Change your version" : "Write your own version"}
                  <span className="sr-only"> for Week {standup.week}</span>
                </Link>
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  </section>
);

/** Someone's standups, on a page for somebody else: the newest sprint, and the ones before it folded away. */
export function StandupsBySprint({ sprints: [newest, ...older], name }: { sprints: SprintStandups[]; name: string }) {
  if (!newest) return null;
  return (
    <>
      <StandupsOfSprint sprint={newest} name={name} />
      {older.length > 0 && (
        <More text={older.length === 1 ? "Show the sprint before" : `Show the ${older.length} sprints before`}>
          {older.map((sprint) => (
            <StandupsOfSprint key={`${sprint.semesterId} ${sprint.sprint}`} sprint={sprint} name={name} />
          ))}
        </More>
      )}
    </>
  );
}
