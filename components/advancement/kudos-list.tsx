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

/** What other fellows wrote about someone who helped them. `about` is that fellow's name, on a page for somebody else. */
export function KudosList({ kudos, about }: { kudos: Thanks[]; about?: string }) {
  if (kudos.length === 0) return <p className="text-muted-foreground">{about ? "None yet." : "None yet. When a fellow picks your name as who helped them, what they wrote is here once their entry is turned in."}</p>;
  const [who, whom] = about ? [about, "them"] : ["you", "them"];
  return (
    <div className="grid gap-2">
      <p>
        {kudos.length === 1 ? "Once" : `${kudos.length} times`}, a fellow wrote that {who} helped {whom}. Helping means explaining it or pairing on it, never handing over code.
      </p>
      <Rows kudos={kudos.slice(0, FIRST)} about={about} />
      {kudos.length > FIRST && (
        <More text={`See the other ${kudos.length - FIRST}`}>
          <Rows kudos={kudos.slice(FIRST)} about={about} />
        </More>
      )}
    </div>
  );
}
