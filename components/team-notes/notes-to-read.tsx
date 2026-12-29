import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { worriesByWeek, worryInWords, type TeamNote, type Worry } from "@/lib/team-notes/notes";
import { cn } from "@/lib/utils";

/** The number always has its words. The darker ones are the ones to look at, and nobody has to see that to read it. */
export const WorryBadge = ({ worry }: { worry: Worry }) => <Badge variant={worry >= 4 ? "default" : "outline"} className="h-auto whitespace-normal">{worryInWords(worry)}</Badge>;

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });

/** One note, with who wrote it. */
export function NoteToRead({ note, showWeek = false, team, children }: { note: TeamNote; showWeek?: boolean; /** When it's about more than one team. */ team?: string; children?: ReactNode }) {
  const { week, worry, text, followUp, followedUp, by, mine, at, changed } = note;
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {showWeek && <span className="font-semibold">Week {week}</span>}
        <WorryBadge worry={worry} />
        {team && <span className="break-words text-muted-foreground">{team}</span>}
      </div>
      <p className="break-words whitespace-pre-wrap">{text}</p>
      {followUp && (
        <p className="break-words">
          <span className="font-medium">{followedUp ? "Followed up:" : "To follow up:"}</span> {followUp}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {mine ? "You" : (by ?? "Someone who isn't here anymore")}, {changed && "changed on "}{DAY.format(new Date(at))}
      </p>
      {children}
    </div>
  );
}

export function NoteList({ notes }: { notes: (TeamNote & { team?: string })[] }) {
  return (
    <ul className="divide-y divide-border">
      {notes.map((note) => (
        <li key={note.id} className="py-4 first:pt-0 last:pb-0">
          <NoteToRead note={note} showWeek team={note.team} />
        </li>
      ))}
    </ul>
  );
}

/** The numbers of the weeks before in one line, oldest first. Two different ones in a week are both there. */
export function WorryLine({ notes, team }: { notes: readonly TeamNote[]; team: string }) {
  const weeks = worriesByWeek(notes);
  if (weeks.length === 0) return null;
  return (
    <ol aria-label={`Weeks before, ${team}`} className="flex flex-wrap gap-1.5 text-sm">
      {weeks.map(({ week, worries }) => (
        <li key={week} className={cn("rounded-md border border-border px-2 py-0.5 tabular-nums", worries.some((worry) => worry >= 4) && "border-foreground font-semibold")}>
          Week {week}: {worries.join(" and ")}
        </li>
      ))}
    </ol>
  );
}
