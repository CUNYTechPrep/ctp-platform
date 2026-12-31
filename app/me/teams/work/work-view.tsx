import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { FilterLinks } from "@/components/homework/filter-links";
import { Lines } from "@/components/team-plan/lines";
import { Timeline } from "@/components/team-plan/timeline";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { FollowUps } from "@/components/team-notes/follow-ups";
import { NotesFold } from "@/components/team-notes/notes-fold";
import { NotesSwitch } from "@/components/team-notes/notes-switch";
import { NoteToRead, WorryLine } from "@/components/team-notes/notes-to-read";
import { WriteNote } from "@/components/team-notes/write-note";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TRACK_LABELS } from "@/lib/permissions";
import type { WorkRow, WorkTeam } from "@/lib/team-badges/work";
import { mostWorried } from "@/lib/team-notes/notes";
import type { NoteSection, TeamToNote } from "@/lib/team-notes/service";
import type { SectionApp, TeamsWeek } from "@/lib/team-notes/week";
import type { Span } from "@/lib/team-plan/timeline";

import { DashboardFrame } from "../../dashboard-frame";
import { TimelineSpan } from "../timeline-span";

const PATH = "/me/teams/work";
const list = (names: string[]) => new Intl.ListFormat("en").format(names);

/** The track and the semester are only there when someone has more than one. */
function sectionInWords(section: NoteSection, all: NoteSection[]) {
  const more = [...(new Set(all.map(({ track }) => track)).size > 1 ? [TRACK_LABELS[section.track]] : []), ...(new Set(all.map(({ semesterId }) => semesterId)).size > 1 ? [section.semester] : [])];
  return [section.name, ...more].join(", ");
}

function planInWords(week: number, { plan, noProject, hasRepo }: WorkTeam): string {
  if (noProject) return "This team has no project, so there's only homework here.";
  if (!plan) return `${hasRepo ? "Its repo doesn't have CTP's GitHub app" : "It doesn't have a repo on the platform yet"}, so there's only homework here.`;
  if (plan.all === 0) return `Week ${week}: nothing planned.`;
  return plan.finished ? `Week ${week}: complete, ${plan.all} ${plan.all === 1 ? "feature" : "features"}.` : `Week ${week}: ${plan.done} of ${plan.all} ${plan.all === 1 ? "feature" : "features"} done.`;
}

function Person({ row: { name, roles, work, homework }, gitHub, showHomework }: { row: WorkRow; gitHub: boolean; showHomework: boolean }) {
  return (
    <TableRow>
      <TableHead scope="row" className="h-auto min-w-36 py-3 align-top whitespace-normal text-foreground">
        {name}
        {roles.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{roles.map((role) => <Badge key={role} variant="secondary">{role}</Badge>)}</span>}
      </TableHead>
      {gitHub &&
        (work ? (
          <>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.closed.length > 0 ? work.closed.length : "Nothing yet"}</TableCell>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.closedInSprint}</TableCell>
            <TableCell className="min-w-48 py-3 align-top whitespace-normal break-words">{work.open.length > 0 ? work.open.join(", ") : "No open issue"}</TableCell>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.reviewedInSprint}</TableCell>
          </>
        ) : (
          <TableCell colSpan={4} className="py-3 align-top whitespace-normal text-muted-foreground">No GitHub account on the platform</TableCell>
        ))}
      {showHomework && <TableCell className="py-3 align-top">{homework === null ? "None" : homework ? "Complete" : "Not yet"}</TableCell>}
    </TableRow>
  );
}

const Team = ({ week, homework, team }: { week: number; homework: number | null; team: WorkTeam }) => (
  <>
    <div>
      {team.project && <p className="break-words text-muted-foreground">{team.project}</p>}
      <p className="font-medium">{planInWords(week, team)}</p>
      {!team.noProject && !team.plansHere && <p>It doesn&apos;t plan on the platform.</p>}
    </div>
    {team.people.length === 0 ? (
      <p className="text-muted-foreground">Nobody is on this team now.</p>
    ) : !team.plan && homework === null ? (
      <p>{list(team.people.map(({ name }) => name))}</p>
    ) : (
      <Table aria-label={`Who's doing what on ${team.name}`}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Fellow</TableHead>
            {team.plan && (
              <>
                <TableHead scope="col" className="text-right">Closed this week</TableHead>
                <TableHead scope="col" className="text-right">Closed this sprint</TableHead>
                <TableHead scope="col">On now</TableHead>
                <TableHead scope="col" className="text-right">PRs reviewed</TableHead>
              </>
            )}
            {homework !== null && <TableHead scope="col">Week {homework} homework</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {team.people.map((row, index) => <Person key={index} row={row} gitHub={team.plan !== null} showHomework={homework !== null} />)}
        </TableBody>
      </Table>
    )}
    {team.standup !== null && team.people.length > 0 && (
      <section aria-label={`Standup of ${team.name}`} className="grid gap-1">
        <h3 className="font-heading text-lg font-semibold">Standup, Week {team.standup}</h3>
        <ul className="divide-y divide-border">
          {team.people.map(({ name, standup }, index) => (
            <li key={index} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
              <p className="font-medium break-words">{name}</p>
              <StandupToRead standup={standup} name={name} />
            </li>
          ))}
        </ul>
      </section>
    )}
  </>
);

/** Folded, because this page can be on a screen in class. The line says how many there are, and not what's in them or that something needs a look. */
function Notes({ userId, week, open, team: { id, name, away, notes, before, followUps } }: { userId: string; week: number; open: boolean; team: TeamToNote }) {
  const mine = notes.find((note) => note.mine) ?? null;
  const others = notes.filter((note) => !note.mine);
  const last = before.filter((note) => note.week === before[0]?.week);
  const counts = [notes.length > 0 ? `${notes.length} written` : "none yet", ...(open && followUps.length > 0 ? [`${followUps.length} to follow up`] : [])];
  return (
    <NotesFold team={{ id, name }} text={`Notes, Week ${week}: ${counts.join(", ")}`} open={open}>
      <WorryLine notes={before} team={name} />
      <FollowUps team={name} followUps={followUps} />
      {away && <p><span className="font-medium">Away in Week {week}:</span> {away.length > 0 ? list(away.map((one) => (one.excused ? `${one.name} (excused)` : one.name))) : "nobody"}</p>}
      {others.map((note) => <NoteToRead key={note.id} note={note} />)}
      <WriteNote key={`${id} ${week}`} userId={userId} team={{ id, name }} week={week} mine={mine} others={others.length} />
      {last.length > 0 && (
        <More text={`What Week ${last[0]!.week} said`} of={name}>
          {last.map((note) => <NoteToRead key={note.id} note={note} />)}
        </More>
      )}
    </NotesFold>
  );
}

type Named = { id: string; name: string };
/** The teams under the app that they build, and the ones without one after them. */
export function byApp(teams: readonly Named[], apps: readonly SectionApp[]): { app: SectionApp | null; teams: Named[] }[] {
  const groups = apps.map((app) => ({ app, teams: teams.filter(({ id }) => app.teams.includes(id)) })).filter((group) => group.teams.length > 0);
  const others = teams.filter(({ id }) => !groups.some((group) => group.teams.some((team) => team.id === id)));
  return [...groups, ...(others.length > 0 ? [{ app: null, teams: others }] : [])];
}

/** Each team of a section in one week: what it planned, who's doing it, and the notes about it. From A to Z. With the notes open someone can ask for the most worried first, and not without, because the order would say it on a screen in class. */
export function WorkView({ userId, tabs, by: asked = "name", open = false, timelineOpen = false, span = "near", notes: { sections, section, teams: noted, ...toNote }, work, timeline, apps, helps }: TeamsWeek & { userId: string; /** The row of pages about teams. */ tabs?: ReactNode; by?: "name" | "worried"; /** The notes are open from the start. */ open?: boolean; timelineOpen?: boolean; span?: Span }) {
  const { weeks, week } = work ?? toNote;
  const by = open ? asked : "name";
  const address = (to: { section?: string; week?: number | null; by?: string; open?: boolean; /** Null while the timeline is closed. */ span?: Span | null }) => {
    const { section: toSection, week: toWeek, by: toBy, open: toOpen, span: toSpan } = { section: section?.id, week, by, open, span: timelineOpen ? span : null, ...to };
    return `${PATH}?${new URLSearchParams({ ...(toSection && { section: toSection }), ...(toWeek != null && { week: String(toWeek) }), ...(toOpen && toBy === "worried" && { by: "worried" }), ...(toOpen && { notes: "open" }), ...(toSpan && { timeline: "open" }), ...(toSpan === "all" && { show: "all" }) })}`;
  };
  const about = new Map(noted.map((team) => [team.id, team]));
  const named = work ? work.teams.map(({ id, name }) => ({ id, name })) : noted;
  const order = by === "worried" ? mostWorried(noted).map(({ id }) => id) : [];
  // A team they're on has no notes here, so it's under the others.
  const teams = by === "worried" ? [...order.map((id) => named.find((team) => team.id === id)!), ...named.filter(({ id }) => !order.includes(id))].filter(Boolean) : named;
  // In the order of the worry, the most worried one comes first, whatever it builds.
  const groups = by === "worried" || apps.length === 0 ? [{ app: null, teams }] : byApp(teams, apps);
  const missing = noted.filter((team) => team.notes.length === 0);
  return (
    <DashboardFrame
      pages={[]}
      current="/me/teams"
      tabs={tabs}
      title="Teams this week"
      description="What each team planned, who's doing it, and your notes. An issue counts for whoever it's assigned to on GitHub."
      who="Only the TAs, instructors and staff of this track can open this page. Fellows see their own team's work, and never the notes. Notes aren't sent to any AI."
    >
      {section && (
        <div className="grid gap-3">
          {sections.length > 1 && <FilterLinks label="Section" options={sections.map((one) => ({ href: address({ section: one.id, week: null }), text: sectionInWords(one, sections), current: one.id === section.id }))} />}
          {weeks.length > 1 && <FilterLinks label="Week" options={weeks.map((one, at) => ({ href: address({ week: one }), text: at === 0 ? `${one}, now` : String(one), current: one === week }))} />}
          {toNote.week !== null && noted.length > 0 && <NotesSwitch folded={address({ open: false })} opened={address({ open: true })} open={open} />}
          {open && teams.length > 1 && <FilterLinks label="Order" options={[{ href: address({ by: "name" }), text: "A to Z", current: by === "name" }, { href: address({ by: "worried" }), text: "Most worried first", current: by === "worried" }]} />}
        </div>
      )}
      {!section ? (
        <EmptyState title="No sections yet" body="Teams are here once their semester has a section with classes." />
      ) : week === null ? (
        <EmptyState title="No class yet" body="This page starts with the section's first class." />
      ) : teams.length === 0 ? (
        <EmptyState title="No teams yet" body="They're here once this section has teams." />
      ) : (
        <>
          {toNote.week !== null && noted.length > 0 && <p role="status" className="font-medium">{missing.length === 0 ? `Every team has a note for Week ${toNote.week}.` : `No note for Week ${toNote.week} yet: ${list(missing.map(({ name }) => name))}.`}</p>}
          {timeline && timeline.teams.length > 0 && (
            <div data-wide className="min-w-0">
              <More text="Timeline of these teams" open={timelineOpen}>
                <p>What each team plans, and what waits for what. Teams don&apos;t see each other&apos;s features unless they build one app.</p>
                <TimelineSpan span={span} address={(to) => address({ span: to })} />
                <Timeline id="timeline" data={timeline} span={span} />
              </More>
            </div>
          )}
          {groups.map(({ app, teams: together }) => {
            const cards = together.map(({ id, name }) => {
              const team = work?.teams.find((one) => one.id === id);
              const its = about.get(id);
              return (
                <AdvancementCard key={id} id={`team-${id}`} title={name} wide>
                  {team ? (
                    <Team week={week} homework={work!.homework} team={team} />
                  ) : (
                    <div>
                      {its!.project && <p className="break-words text-muted-foreground">{its!.project}</p>}
                      <p>{its!.people.length > 0 ? list(its!.people) : "Nobody is on this team now."}</p>
                    </div>
                  )}
                  {(helps[id]?.length ?? 0) > 0 && <p className="break-words">Helps {list(helps[id]!)} with reviews.</p>}
                  {its && toNote.week !== null && <Notes userId={userId} week={toNote.week} open={open} team={its} />}
                  {((team?.plansHere && !team.noProject) || its) && <p><Link href={`${PATH}/${encodeURIComponent(id)}?${new URLSearchParams({ ...(section && { section: section.id }), ...(week !== null && { from: String(week) }), ...(by === "worried" && { by }), ...(open && { notes: "open" }) })}`} className="text-link underline underline-offset-4">Everything about {name}</Link></p>}
                </AdvancementCard>
              );
            });
            if (!app && groups.length === 1) return cards;
            return (
              <section key={app?.name ?? "others"} aria-label={app?.name ?? "Other teams"} data-wide className="grid min-w-0 gap-4">
                <div>
                  <p className="font-heading text-2xl font-semibold break-words">{app?.name ?? "Other teams"}</p>
                  {app && <p className="break-words text-muted-foreground">{app.about}{app.elsewhere.length > 0 && ` ${list(app.elsewhere)} ${app.elsewhere.length === 1 ? "builds" : "build"} it too, in another section.`}</p>}
                  {app?.blocked && (app.blocked.length === 0 ? <p className="mt-1">Nothing is blocked between its teams.</p> : <div className="mt-2"><Lines label={`Blocked between the teams of ${app.name}`} of={app.blocked} /></div>)}
                </div>
                {cards}
              </section>
            );
          })}
        </>
      )}
    </DashboardFrame>
  );
}
