"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";

import { HelpIcon } from "@/components/ctp/help-icon";
import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatClassTime } from "@/lib/homework/weeks";
import { CREDIT, PREP, WORK, type Off, type PersonsPicks, type PicksPage, type PickToRead } from "@/lib/pitches/rules";
import { NO_PROJECT_HAS, UNASSIGNED, USUAL_SIZE, type TeamInput } from "@/lib/teams/teams";
import { cn } from "@/lib/utils";

import { DraftTeams } from "./draft-teams";

const WHY: Record<Off, string> = { withdrawn: "withdrawn", hidden: "hidden", away: "not in this section now", gone: "their account is gone" };
const LINK = "font-medium text-link underline underline-offset-4";

function PickName({ pick }: { pick: PickToRead }) {
  return (
    <>
      <span className="break-words">{pick.title}</span>
      {pick.by && <span className="text-muted-foreground"> by {pick.by}</span>}
      {pick.off && <span className="block font-medium">Not on the list now: {WHY[pick.off]}</span>}
    </>
  );
}

/** The last one is everything from here down. */
const LOWER = 3;
const COLUMNS = ["First", "Second", "Third", "Lower"] as const;

const FILTERS = { all: "Everyone", none: "No team yet", credit: "Needs class credit", nothing: "Nothing ranked" } as const;
type Filter = keyof typeof FILTERS;
const FITS: Record<Filter, (person: PersonsPicks) => boolean> = {
  all: () => true,
  none: ({ teams }) => teams.length === 0,
  credit: ({ theirs, vote }) => theirs || vote?.credit === "YES",
  nothing: ({ theirs, vote }) => !theirs && !vote,
};

const cardId = (userId: string) => `person-${userId}`;
const teamSelect = (userId: string) => `team-of-${userId}`;

/** "Night Owls, 4 of 5". A team without a project can be any size. */
const teamInWords = ({ name, members, noProject }: PicksPage["teams"][number]) => `${name}, ${noProject ? (members === 1 ? "1 person" : `${members} people`) : `${members} of ${USUAL_SIZE}`}`;

/** Names that go to the person's card further down. */
function Names({ people, onGo }: { people: PersonsPicks[]; onGo: (event: MouseEvent, userId: string) => void }) {
  return people.map(({ userId, name }, index) => (
    <span key={userId}>
      {index > 0 && ", "}
      <a href={`#${cardId(userId)}`} className="text-link underline underline-offset-4" onClick={(event) => onGo(event, userId)}>
        {name}
      </a>
    </span>
  ));
}

/** What everyone in a section ranked, and a way to put them on a team. */
export function PicksView({ page }: { page: PicksPage }) {
  const { section, item, votesUntil, votesOpen, people, totals, teams, unassigned, place, teamsHref, listHref } = page;
  /** Who's in the list. Someone they put on a team stays until they pick a filter again, with the answer and Undo. */
  const [picked, setPicked] = useState<{ filter: Filter; ids: Set<string> } | null>(null);
  const shown = picked ? people.filter(({ userId }) => picked.ids.has(userId)) : people;
  const choose = (filter: Filter) => setPicked(filter === "all" ? null : { filter, ids: new Set(people.filter(FITS[filter]).map(({ userId }) => userId)) });
  function goTo(event: MouseEvent, userId: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (picked && !picked.ids.has(userId)) flushSync(() => setPicked(null));
    const card = document.getElementById(cardId(userId));
    card?.scrollIntoView({ block: "start" });
    card?.focus({ preventScroll: true });
  }
  /** Who was put on a team here, until the page knows it too. An answer can come before that. */
  const added = useRef(new Set<string>());
  /** The cards as they are when an answer comes, and not when it was asked for. */
  const order = useRef<PersonsPicks[]>([]);
  /** On to the next card without a team, from the top again after the last one. */
  function changed(after: string, member: boolean) {
    if (!member) return void added.current.delete(after);
    added.current.add(after);
    const at = order.current.findIndex(({ userId }) => userId === after);
    const next = [...order.current.slice(at + 1), ...order.current.slice(0, at)].find(({ userId, teams: on }) => on.length === 0 && !added.current.has(userId));
    if (next) document.getElementById(teamSelect(next.userId))?.focus();
  }
  // Whoever wants it most. Anyone who has it further down is with the others, because they want a project first.
  const wantsPrep = ({ picks }: PersonsPicks) => picks[0]?.key === PREP.key;
  const groups = [
    { id: "people", title: "A project first, or nothing ranked yet", people: shown.filter((person) => !wantsPrep(person)) },
    { id: "prep", title: PREP.title, people: shown.filter(wantsPrep) },
  ];
  if (!people.some(wantsPrep)) groups[0]!.title = `Everyone in ${section.name}`;
  useEffect(() => {
    order.current = groups.flatMap((group) => group.people);
    for (const { userId, teams: on } of people) if (on.length > 0) added.current.delete(userId);
  });
  const flagged = people.filter((person) => person.creditNeedsProject);
  const none = people.filter(FITS.nothing);
  const placed = people.filter(({ teams: on }) => on.length > 0).length;
  return (
    <div>
      <PageHeader back={{ href: listHref ?? teamsHref, text: listHref ? "Project pitches" : "Teams" }} title="What everyone picked" description={`${section.name}. ${!item ? "There's no homework to pitch and rank yet." : votesUntil ? `Rankings ${votesOpen ? "close" : "closed"} ${formatClassTime(new Date(votesUntil))}.` : "Rankings are open."}`} />
      <div className="grid gap-10">
        <WhoSeesIt>Only the instructors and the staff of this track can open this page. Fellows, TAs and EPL partners can&apos;t.</WhoSeesIt>
        <section aria-labelledby="totals" className="grid gap-3">
          <h2 id="totals" className="font-heading text-xl font-semibold">
            How many picked what
          </h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Choice</TableHead>
                {COLUMNS.map((name) => (
                  <TableHead key={name} scope="col" className="text-right">{name}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {totals.map((pick) => (
                <TableRow key={pick.key}>
                  <TableCell>
                    <PickName pick={pick} />
                    {COLUMNS.map((rank, index) => {
                      const who = people.filter(({ picks }) => picks.some((one, place) => one?.key === pick.key && (index < LOWER ? place === index : place >= LOWER)));
                      return (
                        who.length > 0 && (
                          <p key={rank} className="text-sm">
                            {rank}: <Names people={who} onGo={goTo} />
                          </p>
                        )
                      );
                    })}
                  </TableCell>
                  {COLUMNS.map((name, index) => (
                    <TableCell key={name} className="text-right tabular-nums">{index < LOWER ? (pick.places[index] ?? 0) : pick.places.slice(LOWER).reduce((sum, count) => sum + count, 0)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
        <DraftTeams page={page} />
        <section aria-labelledby="teams" className="grid gap-3">
          <div className="flex items-center gap-1">
            <h2 id="teams" className="font-heading text-xl font-semibold">
              One person at a time
            </h2>
            <HelpIcon about="putting people on teams" />
          </div>
          <p>Whoever needs class credit comes first. A fellow sees a team as soon as you add them.</p>
          <p>
            <Link href={teamsHref} className={LINK}>
              Add a team, or take someone off one
            </Link>
          </p>
          {unassigned ? (
            <p>
              Fellows without a project go on {unassigned.name} ({unassigned.members} on it).
            </p>
          ) : (
            <AddUnassigned sectionId={section.id} place={place} />
          )}
          {none.length > 0 && (
            <p className="text-sm">
              {none.length === 1 ? "One fellow" : `${none.length} fellows`} ranked nothing yet: <Names people={none} onGo={goTo} />.
            </p>
          )}
          {flagged.length > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Talk to <Names people={flagged} onGo={goTo} />. They need class credit, which needs a project, and interview prep is their first choice. A draft never puts them on it.
              </span>
            </p>
          )}
          {people.length === 0 && <p className="text-sm text-muted-foreground">Nobody is in this section yet.</p>}
          {people.length > 0 && (
            <>
              <p className="font-medium">
                {placed} of {people.length} {people.length === 1 ? "has" : "have"} a team.
              </p>
              <div role="group" aria-label="Who to show" className="flex flex-wrap gap-1.5 text-sm">
                {(Object.keys(FILTERS) as Filter[]).map((filter) => {
                  const current = (picked?.filter ?? "all") === filter;
                  return (
                    <button key={filter} type="button" aria-pressed={current} onClick={() => choose(filter)} className={cn("rounded-full border px-3 py-1 font-medium", current ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}>
                      {FILTERS[filter]} ({people.filter(FITS[filter]).length})
                    </button>
                  );
                })}
              </div>
              {shown.length === 0 && <p className="text-sm text-muted-foreground">Nobody here.</p>}
            </>
          )}
        </section>
        {groups.map(
          (group) =>
            group.people.length > 0 && (
              <section key={group.id} aria-labelledby={group.id} className="grid gap-3">
                <h2 id={group.id} className="font-heading text-xl font-semibold">
                  {group.title}
                </h2>
                {group.id === "prep" && <p>Interview prep is their first choice.</p>}
                <ul className="grid gap-4">
                  {group.people.map((person) => (
                    <PersonCard key={person.userId} person={person} teams={teams} onChanged={(member) => changed(person.userId, member)} />
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
    </div>
  );
}

function PersonCard({ person: { userId, name, picks, pitched, pitchOff, pitchCredit, theirs, vote, creditNeedsProject, teams: on }, teams, onChanged }: { person: PersonsPicks; teams: PicksPage["teams"]; onChanged: (member: boolean) => void }) {
  return (
    <li id={cardId(userId)} tabIndex={-1} aria-label={name} className="grid min-w-0 scroll-mt-20 gap-4 rounded-lg border border-border bg-card p-4 md:grid-cols-[3fr_2fr]">
      <div className="grid min-w-0 content-start gap-3">
        <h3 className="break-words font-medium">{name}</h3>
        {pitchOff && <p className="text-sm font-medium">An instructor took their pitch off the list.</p>}
        {!theirs && !vote ? (
          <p className="text-sm">{pitched ? "They pitched, and ranked nothing yet." : "Nothing ranked yet."}{pitchCredit && ` For class credit, they said on their pitch: ${CREDIT[pitchCredit]}.`}</p>
        ) : (
          <dl className="grid gap-2 text-sm [&_dd]:break-words [&_dt]:font-medium">
            <div>
              <dt>Needs class credit</dt>
              <dd>
                {theirs ? "Yes, with their own pitch" : vote && CREDIT[vote.credit]}
                {creditNeedsProject && (
                  <span className="mt-1 flex items-start gap-1.5 font-medium">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Credit needs a project, and they want interview prep most
                  </span>
                )}
              </dd>
            </div>
            {theirs ? (
              <div>
                <dt>Their project</dt>
                <dd>{picks[0] ? <PickName pick={picks[0]} /> : "It's gone"}</dd>
              </div>
            ) : (
              <div>
                <dt>Their ranking</dt>
                <dd>
                  <ol className="list-decimal pl-5">
                    {picks.map((pick, place) => (
                      <li key={pick?.key ?? place}>{pick ? <PickName pick={pick} /> : "It's gone"}</li>
                    ))}
                  </ol>
                </dd>
              </div>
            )}
            {vote?.reason && (
              <div>
                <dt>Why</dt>
                <dd>{vote.reason}</dd>
              </div>
            )}
            {vote && vote.work.length > 0 && (
              <div>
                <dt>Wants to work on</dt>
                <dd>{vote.work.map((work) => WORK[work]).join(", ")}</dd>
              </div>
            )}
            {vote?.teammates && (
              <div>
                <dt>Would like on their team</dt>
                <dd>{vote.teammates}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      <PutOnTeam userId={userId} name={name} on={on} teams={teams} onChanged={onChanged} />
    </li>
  );
}

/** One press for the team of whoever does interview prep instead. Who's on it is still up to staff. */
function AddUnassigned({ sectionId, place }: { sectionId: string; place: PicksPage["place"] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function add() {
    setBusy(true);
    setProblem(null);
    const team = { ...place, id: null, name: "", sectionId, noProject: true, project: "", projectUrl: "" } satisfies TeamInput;
    const response = await fetch("/api/admin/teams", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(team) }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { message?: string } | null | undefined;
    setBusy(false);
    if (!response?.ok) return setProblem(response ? (body?.message ?? "That wasn't saved. Try again in a moment.") : "The platform can't be reached right now. Reload the page before you go on.");
    router.refresh();
  }
  return (
    <div className="grid justify-items-start gap-2">
      <p>
        Fellows without a project can have a team too. It has {NO_PROJECT_HAS}, and it&apos;s called {UNASSIGNED} until you give it a name.
      </p>
      <Button variant="outline" disabled={busy} onClick={() => void add()}>
        {busy ? "Adding…" : "Add a team without a project"}
      </Button>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

/** `wrong` is null when it's saved. Without an answer, or signed out, a newer page would only take away the draft on this one. */
async function setMember(teamId: string, userId: string, member: boolean): Promise<{ wrong: string | null; newer: boolean }> {
  const response = await fetch("/api/admin/teams/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ teamId, userId, member }) }).catch(() => null);
  if (response?.ok) return { wrong: null, newer: true };
  const body = (await response?.json().catch(() => null)) as { message?: string } | null | undefined;
  return { wrong: response ? (body?.message ?? "That wasn't saved. Try again in a moment.") : "The platform can't be reached right now. Try again in a moment.", newer: response?.status === 404 || response?.status === 409 };
}

function PutOnTeam({ userId, name, on, teams, onChanged }: { userId: string; name: string; on: string[]; teams: PicksPage["teams"]; /** They're on one now, or were taken off again. */ onChanged: (member: boolean) => void }) {
  const id = teamSelect(userId);
  const saidId = useId();
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string; /** The team they were just put on. */ undo?: { id: string; name: string } } | null>(null);
  /** The select can't take the focus while it's busy, and Undo goes away with a press. */
  const [undone, setUndone] = useState(false);
  const open = teams.filter((team) => !on.includes(team.name));
  const canAdd = open.length > 0;
  useEffect(() => {
    // Without another team to pick, the select comes back a moment after the answer.
    if (!undone || busy || !canAdd) return;
    setUndone(false);
    document.getElementById(id)?.focus();
  }, [undone, busy, canAdd, id]);

  async function add() {
    const team = open.find((one) => one.id === picked);
    if (!team) return setSaid((before) => ({ ok: false, text: "Pick a team first.", undo: before?.undo }));
    setBusy(true);
    const { wrong, newer } = await setMember(team.id, userId, true);
    setBusy(false);
    // What went wrong takes nothing back, so Undo stays for the one before.
    setSaid((before) => (wrong ? { ok: false, text: wrong, undo: before?.undo } : { ok: true, text: `${name} is on ${team.name}, and can see it now.`, undo: { id: team.id, name: team.name } }));
    if (!wrong) {
      setPicked("");
      onChanged(true);
    }
    if (newer) router.refresh();
  }
  async function undo(team: { id: string; name: string }) {
    setBusy(true);
    const { wrong, newer } = await setMember(team.id, userId, false);
    setBusy(false);
    setSaid(wrong ? { ok: false, text: wrong, undo: team } : { ok: true, text: `${name} isn't on ${team.name} anymore.` });
    setUndone(!wrong);
    if (!wrong) onChanged(false);
    if (newer) router.refresh();
  }
  return (
    <div className="grid min-w-0 content-start gap-2">
      <p className="text-sm">
        <span className="font-medium">Team:</span> {on.length > 0 ? on.join(", ") : "none yet"}
      </p>
      {canAdd && (
        <>
          <Label htmlFor={id}>
            Put on a team<span className="sr-only"> {name}</span>
          </Label>
          <div className="flex min-w-0 gap-2">
            <Select value={picked} onValueChange={setPicked} disabled={busy}>
              <SelectTrigger id={id} className="min-w-0 flex-1" aria-describedby={said ? saidId : undefined}>
                <SelectValue placeholder="Pick a team" />
              </SelectTrigger>
              <SelectContent>
                {open.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {teamInWords(team)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" disabled={busy} onClick={() => void add()}>
              {busy ? "Saving…" : "Add"}
              <span className="sr-only"> {name}</span>
            </Button>
          </div>
        </>
      )}
      {said && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p id={saidId} role={said.ok ? "status" : "alert"} className={said.ok ? "text-sm" : "text-sm text-destructive"}>
            {said.text}
          </p>
          {said.undo && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void undo(said.undo!)}>
              Undo<span className="sr-only"> for {name}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
