import { More } from "@/components/advancement/card";
import type { Thanks } from "@/lib/badges/advocacy";

const FIRST = 3;

function Rows({ kudos, about }: { kudos: Thanks[]; about?: string }) {
  return (
    <ul className="divide-y divide-border">
      {kudos.map(({ submissionId, from, week, text, seen }, index) => (
        <li key={`${submissionId} ${index}`} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
          <div>
            <p className="font-semibold break-words">{from}</p>
            <p className="text-sm text-muted-foreground">Week {week}</p>
          </div>
          <div className="min-w-0">
            <p className="break-words">{text}</p>
            {about && !seen && <p className="text-sm text-muted-foreground">{about} doesn&apos;t see this one, because they weren&apos;t picked from the list.</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What other fellows wrote about someone who helped them. It never says how many there are: they're given unevenly, and it's no score. `about` is that fellow's name, on a page for somebody else. */
export function KudosList({ kudos, about }: { kudos: Thanks[]; about?: string }) {
  const level = <p>Kudos are one way to show Collaboration for FE4. FE2 and FE3 don&apos;t go by them.</p>;
  if (kudos.length === 0)
    return (
      <div className="grid gap-2">
        {level}
        <p className="text-muted-foreground">{about ? "None yet." : "None yet. When a fellow picks your name as who helped them, what they wrote is here once their entry is turned in."}</p>
      </div>
    );
  return (
    <div className="grid gap-2">
      {level}
      <p>This is what fellows wrote about how {about ?? "you"} helped them. Helping means explaining it or pairing on it, never handing over code.</p>
      <Rows kudos={kudos.slice(0, FIRST)} about={about} />
      {kudos.length > FIRST && (
        <More text="See more kudos">
          <Rows kudos={kudos.slice(FIRST)} about={about} />
        </More>
      )}
    </div>
  );
}
