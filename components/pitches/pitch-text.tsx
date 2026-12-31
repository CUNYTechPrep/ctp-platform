import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { CREDIT, type Credit, type PitchToRead, type PitchWords } from "@/lib/pitches/rules";

/** What a pitch says, for whoever reads it. Its title is above it. */
export function PitchText({ problem, audience, canDo, solo, lookingFor }: PitchWords) {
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

/** The pitches of a section, with who wrote them. The long part is folded, so there can be many. */
export function PitchList<Pitch extends PitchToRead & { /** Only for whoever reads votes. */ credit?: Credit | null; /** Only for whoever looks after the section. */ off?: boolean }>({ pitches, note, below }: { pitches: Pitch[]; /** Goes next to a pitch, like that it changed. */ note?: (id: string) => string | null; /** What an instructor sees and does under each one. */ below?: (pitch: Pitch) => ReactNode }) {
  return (
    <ul className="grid gap-4">
      {pitches.map((pitch) => (
        <li key={pitch.id} className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
          <div>
            <h4 className="wrap-anywhere font-medium">
              {pitch.title} {pitch.off && <Badge variant="outline">Off the list</Badge>}
            </h4>
            <p className="text-sm text-muted-foreground">Pitched by {pitch.by}</p>
            {pitch.solo && <p className="text-sm">They want to build it alone.</p>}
            {pitch.credit !== undefined && <p className="text-sm">For class credit: {pitch.credit ? CREDIT[pitch.credit] : "didn't say"}</p>}
            {note?.(pitch.id) && <p className="text-sm font-medium">{note(pitch.id)}</p>}
          </div>
          <p className="line-clamp-2 text-sm wrap-anywhere">{pitch.problem}</p>
          <details>
            <summary className="w-fit cursor-pointer text-sm font-medium text-link">
              Read the whole pitch<span className="sr-only">: {pitch.title}</span>
            </summary>
            <div className="mt-3">
              <PitchText {...pitch} />
            </div>
          </details>
          {below?.(pitch)}
        </li>
      ))}
    </ul>
  );
}
