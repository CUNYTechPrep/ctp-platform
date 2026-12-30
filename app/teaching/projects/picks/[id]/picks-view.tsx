"use client";

import { ArrowLeft, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatClassTime } from "@/lib/homework/weeks";
import { CREDIT, PREP, WORK, type Off, type PersonsPicks, type PicksPage, type PickToRead } from "@/lib/pitches/rules";
import { NO_PROJECT_HAS, UNASSIGNED, type TeamInput } from "@/lib/teams/teams";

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

/** What everyone in a section picked, and a way to put them on a team. */
export function PicksView({ page }: { page: PicksPage }) {
  const { section, item, votesUntil, votesOpen, people, totals, teams, unassigned, place, teamsHref, listHref } = page;
  // Whoever wants it most. A second choice is with the others, because they want a project first.
  const wantsPrep = ({ picks }: PersonsPicks) => picks[0]?.key === PREP.key;
  const groups = [
    { id: "people", title: "A project first, or no pick yet", people: people.filter((person) => !wantsPrep(person)) },
    { id: "prep", title: PREP.title, people: people.filter(wantsPrep) },
  ];
  if (groups[1]!.people.length === 0) groups[0]!.title = `Everyone in ${section.name}`;
  const flagged = people.filter((person) => person.creditNeedsProject).map(({ name }) => name);
  const none = people.filter(({ pitched, vote }) => !pitched && !vote).length;
  return (
    <div>
      <Link href={listHref ?? teamsHref} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> {listHref ? "Project pitches" : "Teams"}
      </Link>
      <PageHeader title="What everyone picked" description={`${section.name}. ${!item ? "There's no homework to pitch and vote yet." : votesUntil ? `Votes ${votesOpen ? "close" : "closed"} ${formatClassTime(new Date(votesUntil))}.` : "Votes are open."}`} />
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
                <TableHead scope="col" className="text-right">First</TableHead>
                <TableHead scope="col" className="text-right">Second</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {totals.map((pick) => (
                <TableRow key={pick.key}>
                  <TableCell>
                    <PickName pick={pick} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{pick.first}</TableCell>
                  <TableCell className="text-right tabular-nums">{pick.second}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
        <section aria-labelledby="teams" className="grid gap-3">
          <h2 id="teams" className="font-heading text-xl font-semibold">
            Putting teams together
          </h2>
          <p>Whoever needs class credit comes first. Nothing here puts anyone on a team by itself, and a fellow sees a team as soon as you add them.</p>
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
          {none > 0 && <p className="text-sm text-muted-foreground">{none === 1 ? "One fellow has" : `${none} fellows have`} no pitch and no vote yet.</p>}
          {flagged.length > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Talk to {flagged.join(", ")}. They need class credit, which needs a project, and they picked interview prep.
              </span>
            </p>
          )}
          {people.length === 0 && <p className="text-sm text-muted-foreground">Nobody is in this section yet.</p>}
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
                    <PersonCard key={person.userId} person={person} teams={teams} />
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
    </div>
  );
}

function PersonCard({ person: { userId, name, picks, pitched, vote, creditNeedsProject, teams: on }, teams }: { person: PersonsPicks; teams: PicksPage["teams"] }) {
  const [first, second] = picks;
  return (
    <li className="grid min-w-0 gap-4 rounded-lg border border-border bg-card p-4 md:grid-cols-[3fr_2fr]">
      <div className="grid min-w-0 content-start gap-3">
        <h3 className="break-words font-medium">{name}</h3>
        {!pitched && !vote ? (
          <p className="text-sm">No pitch and no vote yet.</p>
        ) : (
          <dl className="grid gap-2 text-sm [&_dd]:break-words [&_dt]:font-medium">
            <div>
              <dt>Needs class credit</dt>
              <dd>
                {vote ? CREDIT[vote.credit] : "Didn't say"}
                {creditNeedsProject && (
                  <span className="mt-1 flex items-start gap-1.5 font-medium">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Credit needs a project, and they picked interview prep
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>First choice{pitched && ", their own pitch"}</dt>
              <dd>{first ? <PickName pick={first} /> : "It's gone"}</dd>
            </div>
            <div>
              <dt>{pitched ? "Backup" : "Second choice"}</dt>
              <dd>{second ? <PickName pick={second} /> : "None"}</dd>
            </div>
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
      <PutOnTeam userId={userId} name={name} on={on} teams={teams} />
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

function PutOnTeam({ userId, name, on, teams }: { userId: string; name: string; on: string[]; teams: PicksPage["teams"] }) {
  const id = useId();
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const open = teams.filter((team) => !on.includes(team.name));

  async function add() {
    const team = open.find((one) => one.id === picked);
    if (!team) return setSaid({ ok: false, text: "Pick a team first." });
    setBusy(true);
    const response = await fetch("/api/admin/teams/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ teamId: team.id, userId, member: true }) }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { message?: string } | null | undefined;
    setBusy(false);
    setSaid(response?.ok ? { ok: true, text: `${name} is on ${team.name}, and can see it now.` } : { ok: false, text: response ? (body?.message ?? "That wasn't saved. Try again in a moment.") : "The platform can't be reached right now. Reload the page before you go on." });
    if (response?.ok) setPicked("");
    router.refresh();
  }
  return (
    <div className="grid min-w-0 content-start gap-2">
      <p className="text-sm">
        <span className="font-medium">Team:</span> {on.length > 0 ? on.join(", ") : "none yet"}
      </p>
      {open.length > 0 && (
        <>
          <Label htmlFor={id}>
            Put on a team<span className="sr-only"> {name}</span>
          </Label>
          <div className="flex min-w-0 gap-2">
            <Select value={picked} onValueChange={setPicked} disabled={busy}>
              <SelectTrigger id={id} className="min-w-0 flex-1" aria-describedby={said ? `${id}-said` : undefined}>
                <SelectValue placeholder="Pick a team" />
              </SelectTrigger>
              <SelectContent>
                {open.map((team) => (
                  <SelectItem key={team.id} value={team.id}>{`${team.name} (${team.members} on it)`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" disabled={busy} onClick={() => void add()}>
              {busy ? "Adding…" : "Add"}
              <span className="sr-only"> {name}</span>
            </Button>
          </div>
        </>
      )}
      {said && (
        <p id={`${id}-said`} role={said.ok ? "status" : "alert"} className={said.ok ? "text-sm" : "text-sm text-destructive"}>
          {said.text}
        </p>
      )}
    </div>
  );
}
