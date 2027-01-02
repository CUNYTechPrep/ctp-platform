"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { Published, PublishList } from "@/lib/brainstorm/outgoing";
import { whoHas, type SharedIssue, type SharedPage } from "@/lib/brainstorm/shared";
import { SIZES } from "@/lib/team-plan/sizes";
import { cn } from "@/lib/utils";

import { talk } from "./talk";

const PATH = "/api/me/team-issues";
const LINK = "text-link underline underline-offset-4";
const LIST = new Intl.ListFormat("en");
const count = (issues: readonly SharedIssue[]) => (issues.length === 1 ? "1 issue" : `${issues.length} issues`);
const NOBODYS = "none";
const COLUMNS = { nobody: "sm:grid-cols-[minmax(0,1fr)_9rem_5.5rem_8rem] sm:gap-x-4", someone: "sm:grid-cols-[minmax(0,1fr)_8rem_9rem_5.5rem] sm:gap-x-4" };

/** Every open issue of a repo that teams share: what nobody has on top, and then the rest. It says which team has an issue, and who. */
export function SharedBacklog({ page, takes }: { page: SharedPage; /** They can take one here, and not only on GitHub. */ takes: boolean }) {
  const { teamId, team, teams, more, url } = page;
  const id = useId();
  const [of, setOf] = useState("");
  const [asks, setAsks] = useState<SharedIssue | null>(null);
  const shows = ({ teams: whose }: SharedIssue) => of === "" || (of === NOBODYS ? whose.length === 0 : whose.some((one) => one.id === of));
  const [nobody, someone] = [page.nobody.filter(shows), page.someone.filter(shows)];
  // What they can take of the ones that show now.
  const [free, moves] = [nobody.some((one) => one.free), nobody.some((one) => one.moves)];
  const asksFirst = nobody.some((one) => !one.free && !one.moves && one.teams.every(({ id: whose }) => whose !== teamId));
  const pressed = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLParagraphElement>(null);
  const last = ({ free: isFree, moves: isTheirs, teams: whose, number, title }: SharedIssue, take: ReactNode) => (isFree || isTheirs ? take : <span className="text-sm text-muted-foreground"><span className="sr-only">{`${title} #${number}: `}</span>{whose.some((one) => one.id === teamId) ? "Yours" : "Ask them first"}</span>);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-of`}>Team</Label>
        <select id={`${id}-of`} className="h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm" value={of} onChange={(event) => setOf(event.target.value)}>
          <option value="">{teams.length === 2 ? "Both teams" : `All ${teams.length} teams`}</option>
          {page.nobody.some((one) => one.free) && <option value={NOBODYS}>No team yet</option>}
          {teams.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
        </select>
      </div>
      <AdvancementCard id="free" title="Nobody has it" help={<HelpIcon about="all teams' issues" />}>
        {nobody.length === 0 ? <p ref={start} tabIndex={-1} className="text-muted-foreground outline-none">{of === "" ? "Somebody has every open issue." : "There's none here."}</p> : (
          <>
            <p ref={start} tabIndex={-1} className="scroll-mt-20 outline-none">{count(nobody)}. {takes && moves ? `Is your team out of work? Take one ${free ? "that no team has yet, or one " : ""}that another team didn't start.` : free ? (takes ? "Is your team out of work? Take one that no team has yet." : "One that no team has yet is free. Give it your team's label on GitHub to take it.") : nobody.every(({ teams: whose }) => whose.some((one) => one.id === teamId)) ? "All of them are your team's." : "To help another team with one, ask them first."}{(free || moves) && asksFirst && " On the others, talk to that team first: they may have plans with it."}</p>
            <Table label="Nobody has it" issues={nobody} columns={COLUMNS.nobody} last={{ head: "Take it", of: (issue) => last(issue, takes ? <Button type="button" size="sm" variant="outline" onClick={(event) => { pressed.current = event.currentTarget; setAsks(issue); }}>Take it<span className="sr-only">{`: ${issue.title}`}</span></Button> : "Free") }} />
          </>
        )}
      </AdvancementCard>
      <AdvancementCard id="taken" title="Someone has it">
        {someone.length === 0 ? <p className="text-muted-foreground">{of === "" ? "Nobody has an open issue yet." : "There's none here."}</p> : (
          <>
            <p>{count(someone)}. To help with one, ask the person who has it.</p>
            <Table label="Someone has it" issues={someone} columns={COLUMNS.someone} who />
          </>
        )}
        <p className="text-sm text-muted-foreground">Change an issue on GitHub, and it changes here. {more > 0 && `${more === 1 ? "One more has" : `${more} more have`} no team that we know, so ${more === 1 ? "it's" : "they're"} only there. `}<a href={url} target="_blank" rel="noreferrer" className={LINK}>See all issues on GitHub<span className="sr-only">, in a new tab</span></a></p>
      </AdvancementCard>
      {asks && <TakeIt key={asks.number} issue={asks} teamId={teamId} team={team} onClose={() => setAsks(null)} onClosed={(took) => (!took && pressed.current?.isConnected ? pressed : start).current?.focus()} />}
    </>
  );
}

/** On a phone, who has it, the team and the size are under the title. */
function Table({ label, issues, columns, who = false, last }: { label: string; issues: readonly SharedIssue[]; columns: string; who?: boolean; last?: { head: string; of: (issue: SharedIssue) => ReactNode } }) {
  const head = (text: string) => <span role="columnheader">{text}</span>;
  return (
    <div role="table" aria-label={label}>
      <div role="rowgroup" className="max-sm:sr-only"><div role="row" className={cn("grid pb-2 text-sm font-medium text-muted-foreground", columns)}>{head("Issue")}{head("Team")}{who && head("Who")}{head("Size")}{last && head(last.head)}</div></div>
      <div role="rowgroup" className="divide-y divide-border border-t border-border">
        {issues.map((issue) => (
          <div role="row" key={issue.number} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2.5", columns)}>
            <span role="rowheader" className="min-w-0 wrap-anywhere"><AppLink href={issue.url} className={LINK}>{issue.title}</AppLink> <span className="text-muted-foreground">#{issue.number}</span></span>
            <div className="order-3 col-span-2 flex flex-wrap gap-x-1.5 text-sm text-muted-foreground sm:order-none sm:contents sm:text-base">
              <span role="cell" className="min-w-0 wrap-anywhere sm:text-foreground">{issue.teams.length === 0 ? "No team yet" : LIST.format(issue.teams.map(({ name }) => name))}</span>
              {who && <span role="cell" className="min-w-0 wrap-anywhere max-sm:order-first max-sm:after:content-[','] sm:text-foreground">{whoHas(issue.who)}</span>}
              <span role="cell" className="max-sm:before:content-['·_'] sm:text-foreground">{issue.size ? SIZES[issue.size].name : "No size"}</span>
            </div>
            {last && <span role="cell" className="order-2 sm:order-none">{last.of(issue)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Asks GitHub how the issue is there, says what would change, and changes exactly that with one press. */
function TakeIt({ issue: { number, title, moves, teams }, teamId, team, onClose, onClosed }: { issue: SharedIssue; teamId: string; team: string; onClose: () => void; /** Puts the keyboard back in the list. */ onClosed: (took: boolean) => void }) {
  const router = useRouter();
  const [list, setList] = useState<PublishList | null>(null);
  const [says, setSays] = useState("");
  const [busy, setBusy] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const took = useRef(false);
  useAskBeforeLeaving(() => busy, "It's still asking GitHub, and only this page says what became of it. Leave anyway?");
  useEffect(() => {
    let here = true;
    void talk<PublishList>(`${PATH}/take`, { method: "POST", body: JSON.stringify({ teamId, number }) }).then((answer) => {
      if (!here) return;
      if (typeof answer === "string") setSays(answer);
      else setList(answer);
    });
    return () => { here = false; };
  }, [teamId, number]);
  // The button that they pressed is gone by then.
  useEffect(() => {
    if (says) back.current?.focus();
  }, [says]);

  async function take() {
    if (busy || !list) return;
    setBusy(true);
    const answer = await talk<Published>(PATH, { method: "PUT", body: JSON.stringify({ list: list.id }) }, "We lost the connection, so we can't say if your team has it. Look at the issue on GitHub before you try again.");
    setBusy(false);
    router.refresh();
    const result = typeof answer === "string" ? null : answer.rows[0]?.result;
    took.current = result?.is === "done";
    if (took.current && !result?.note) {
      toast.success(`“${title}” is in the Backlog of ${team}`);
      return onClose();
    }
    setList(null);
    setSays(typeof answer === "string" ? answer : `${result?.is === "done" ? "" : result?.is === "unknown" ? "Not sure. " : "Nothing changed. "}${result?.note ?? ""}`);
  }

  const does = list?.rows[0]?.does ?? [];
  const { from, waits = [] } = list?.rows[0] ?? { from: moves ? teams[0]?.name : null };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(took.current); }}>
        <DialogHeader>
          <DialogTitle>Take “{title}”{from && ` from ${from}`}?</DialogTitle>
          <DialogDescription>{says ? "What became of it is below." : `It ${from ? "moves" : "goes"} to the Backlog of ${team}${list?.people.length === 0 ? "" : ", with your name on it"}.${from ? ` ${from} see that your team took it${list?.people.length === 0 ? "" : ", and that you have it"}.` : ""}`}</DialogDescription>
        </DialogHeader>
        {says ? <p role="alert" className="font-medium wrap-anywhere">{says}</p> : list ? (
          <div className="grid gap-2">
            <p className="font-medium wrap-anywhere">What changes on #{number} on GitHub</p>
            <ul aria-label="What changes on GitHub" className="list-disc pl-5">{does.map((one) => <li key={one} className="wrap-anywhere">{one}</li>)}</ul>
            {waits.length > 0 && <p className="wrap-anywhere">{from} wait for it with {LIST.format(waits.map((one) => `“${one}”`))}. Tell them when you'll have it done.</p>}
            <p className="text-sm">The repo is public, so anyone can read that.</p>
          </div>
        ) : <p role="status">Asking GitHub how it is there…</p>}
        <DialogFooter className="gap-2">
          <Button ref={back} type="button" variant={says ? "default" : "ghost"} onClick={onClose} disabled={busy}>{says ? "Back to the list" : "Leave it there"}</Button>
          {!says && <Button type="button" onClick={() => void take()} disabled={!list || busy}>{busy ? "Taking it…" : "Take it"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
