import { More } from "@/components/advancement/card";
import { BOXES, type Standup, type StandupNote } from "@/lib/standup/notes";
import type { SprintStandups } from "@/lib/standup/service";
import { weeksInWords } from "@/lib/team-badges/board";

function Version({ note, by }: { note: StandupNote; by: string }) {
  return (
    <div className="grid gap-1">
      <dl className="grid gap-1">
        {BOXES.filter(({ id }) => note[id]).map(({ id, name }) => (
          <div key={id} className="grid gap-x-3 sm:grid-cols-[6rem_1fr]">
            <dt className="font-medium">{name}</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap">{note[id]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">{by}</p>
    </div>
  );
}

/** What someone said at one standup, and who wrote it down. With two versions, their own is first. */
export function StandupToRead({ standup: { note, own }, name }: { standup: Standup; /** Whose it is: "you" for their own page. */ name: string }) {
  if (!note && !own) return <p className="text-muted-foreground">Not filled in</p>;
  return (
    <div className="grid gap-3">
      {own && <Version note={own} by={name === "you" ? "You wrote this" : `${name} wrote this`} />}
      {note && <Version note={note} by={`${note.by ?? "Someone on the team"} wrote this${own ? " too" : ""}`} />}
    </div>
  );
}

const Sprint = ({ sprint: { sprint, weeks, notes }, name }: { sprint: SprintStandups; name: string }) => (
  <section aria-label={sprint === 0 ? "Before Sprint 1" : `Sprint ${sprint}`} className="grid gap-1">
    <h3 className="font-heading text-lg font-semibold">{sprint === 0 ? "Before Sprint 1" : `Sprint ${sprint}, ${weeksInWords(weeks)}`}</h3>
    <ul className="divide-y divide-border">
      {notes.map((standup) => (
        <li key={`${standup.week} ${standup.team}`} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr] sm:gap-4">
          <p>
            <span className="font-semibold">Week {standup.week}</span>
            <span className="block text-sm break-words text-muted-foreground">{standup.team}</span>
          </p>
          <StandupToRead standup={standup} name={name} />
        </li>
      ))}
    </ul>
  </section>
);

/** Someone's standups: the newest sprint, and the ones before it folded away. */
export function StandupsBySprint({ sprints: [newest, ...older], name }: { sprints: SprintStandups[]; name: string }) {
  if (!newest) return null;
  return (
    <>
      <Sprint sprint={newest} name={name} />
      {older.length > 0 && (
        <More text={older.length === 1 ? "Show the sprint before" : `Show the ${older.length} sprints before`}>
          {older.map((sprint) => (
            <Sprint key={`${sprint.semesterId} ${sprint.sprint}`} sprint={sprint} name={name} />
          ))}
        </More>
      )}
    </>
  );
}
