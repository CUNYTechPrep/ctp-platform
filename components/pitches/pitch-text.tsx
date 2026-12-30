import type { PitchInput, PitchToRead } from "@/lib/pitches/rules";

/** What a pitch says, for whoever reads it. Its title is above it. */
export function PitchText({ problem, audience, canDo, solo, lookingFor }: PitchInput) {
  return (
    <dl className="grid gap-3 text-sm [&_dd]:whitespace-pre-line [&_dd]:wrap-anywhere [&_dt]:font-medium">
      <div>
        <dt>The problem</dt>
        <dd>{problem}</dd>
      </div>
      <div>
        <dt>Who it&apos;s for</dt>
        <dd>{audience}</dd>
      </div>
      <div>
        <dt>What they can do with it</dt>
        <dd>
          <ul className="grid list-disc gap-1 pl-5">
            {canDo.map((thing, index) => (
              <li key={index}>{thing}</li>
            ))}
          </ul>
        </dd>
      </div>
      <div>
        <dt>Looking for</dt>
        <dd>{solo ? "Nobody. They want to build it alone." : lookingFor}</dd>
      </div>
    </dl>
  );
}

/** The pitches of a section, with who wrote them. */
export function PitchList({ pitches, note }: { pitches: PitchToRead[]; /** Goes next to a pitch, like that it changed. */ note?: (id: string) => string | null }) {
  return (
    <ul className="grid gap-4">
      {pitches.map((pitch) => (
        <li key={pitch.id} className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
          <div>
            <h4 className="wrap-anywhere font-medium">{pitch.title}</h4>
            <p className="text-sm text-muted-foreground">Pitched by {pitch.by}</p>
            {note?.(pitch.id) && <p className="text-sm font-medium">{note(pitch.id)}</p>}
          </div>
          <PitchText {...pitch} />
        </li>
      ))}
    </ul>
  );
}
