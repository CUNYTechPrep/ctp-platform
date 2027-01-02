import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { whoHas } from "@/lib/brainstorm/shared";
import type { TakenIssue } from "@/lib/brainstorm/taken";
import { cn } from "@/lib/utils";

const LINK = "text-link underline underline-offset-4";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
const COLUMNS = "sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)_minmax(0,9rem)_6.5rem] sm:gap-x-4";

/** What other teams took out of the Backlog. It goes when the next sprint starts. On a phone, the team, who has it and the day are under the title. */
export function TakenCard({ id = "taken", taken, own = false }: { id?: string; taken: readonly TakenIssue[]; /** They're on the team. */ own?: boolean }) {
  if (taken.length === 0) return null;
  const head = (text: string) => <span role="columnheader">{text}</span>;
  return (
    <AdvancementCard id={id} title="Taken by another team">
      <p>{taken.length === 1 ? "One issue" : `${taken.length} issues`} left {own ? "your" : "the"} Backlog.</p>
      <div role="table" aria-label="Taken by another team">
        <div role="rowgroup" className="max-sm:sr-only"><div role="row" className={cn("grid pb-2 text-sm font-medium text-muted-foreground", COLUMNS)}>{head("Issue")}{head("Team that took it")}{head("Who has it now")}{head("When")}</div></div>
        <div role="rowgroup" className="divide-y divide-border border-t border-border">
          {taken.map(({ number, title, url, by, who, at }) => (
            <div role="row" key={number} className={cn("grid items-center gap-y-0.5 py-2.5", COLUMNS)}>
              <span role="rowheader" className="min-w-0 wrap-anywhere"><AppLink href={url} className={LINK}>{title}</AppLink> <span className="text-muted-foreground">#{number}</span></span>
              <div className="flex flex-wrap gap-x-1.5 text-sm text-muted-foreground sm:contents sm:text-base">
                <span role="cell" className="min-w-0 wrap-anywhere sm:text-foreground"><span className="sm:hidden">Taken by </span>{by}</span>
                <span role="cell" className="min-w-0 wrap-anywhere max-sm:before:content-['·_'] sm:text-foreground">{whoHas(who) ? <><span className="sm:hidden">now with </span>{whoHas(who)}</> : <>Nobody<span className="sm:hidden"> has it now</span></>}</span>
                <span role="cell" className="max-sm:before:content-['·_'] sm:text-foreground"><time dateTime={at}>{DAY.format(new Date(at))}</time></span>
              </div>
            </div>
          ))}
        </div>
      </div>
      {own && <p className="text-sm text-muted-foreground">Do you still need {taken.length === 1 ? "it" : "one"} for something? Talk to whoever has it now.</p>}
    </AdvancementCard>
  );
}
