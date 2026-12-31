import { CREDIT, type Credit, type PitchToRead, type PitchWords } from "@/lib/pitches/rules";
import { cn } from "@/lib/utils";

/** What a pitch says, for whoever reads it. Its title is above it. */
export function PitchText({ problem, audience, canDo, solo, lookingFor, large = false }: PitchWords & { /** Where it's the one thing on the page. */ large?: boolean }) {
  return (
    <dl className={cn("grid gap-3 [&_dd]:max-w-prose [&_dd]:whitespace-pre-line [&_dd]:wrap-anywhere", large ? "gap-4 [&_dt]:font-heading [&_dt]:text-lg [&_dt]:font-semibold" : "text-sm [&_dt]:font-medium")}>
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

/** The pitches of a section, with who wrote them, for its TA and its instructors. The long part is folded, so there can be many. */
export function PitchList({ pitches }: { pitches: (PitchToRead & { /** Only for whoever reads votes. */ credit?: Credit | null })[] }) {
  return (
    <ul className="grid gap-4">
      {pitches.map((pitch) => (
        <li key={pitch.id} className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
          <div>
            <h4 className="wrap-anywhere font-medium">{pitch.title}</h4>
            <p className="text-sm text-muted-foreground">Pitched by {pitch.by}</p>
            {pitch.solo && <p className="text-sm">They want to build it alone.</p>}
            {pitch.credit !== undefined && <p className="text-sm">For class credit: {pitch.credit ? CREDIT[pitch.credit] : "didn't say"}</p>}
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
        </li>
      ))}
    </ul>
  );
}
