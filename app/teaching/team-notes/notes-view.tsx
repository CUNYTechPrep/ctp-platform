import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { NoteToRead, WorryLine } from "@/components/team-notes/notes-to-read";
import { TRACK_LABELS } from "@/lib/permissions";
import { mostWorried } from "@/lib/team-notes/notes";
import type { NoteSection, NotesPage, TeamToNote } from "@/lib/team-notes/service";

import { FollowUps } from "./follow-ups";
import { WriteNote } from "./write-note";

export const STAFF_ONLY = "Only the TAs, instructors and staff of this track see this. Fellows never do, and it isn't sent to any AI.";
export type NoteOrder = "name" | "worried";

const PATH = "/teaching/team-notes";
const address = (section: string, week: number | null, by: NoteOrder) => `${PATH}?${new URLSearchParams({ section, ...(week !== null && { week: String(week) }), ...(by === "worried" && { by }) })}`;
const list = (names: string[]) => new Intl.ListFormat("en").format(names);

/** The track and the semester are only there when someone has more than one. */
function sectionInWords(section: NoteSection, all: NoteSection[]) {
  const more = [...(new Set(all.map(({ track }) => track)).size > 1 ? [TRACK_LABELS[section.track]] : []), ...(new Set(all.map(({ semesterId }) => semesterId)).size > 1 ? [section.semester] : [])];
  return [section.name, ...more].join(", ");
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="font-medium">{name}</dt>
    <dd className="break-words">{children}</dd>
  </div>
);

function Facts({ week, team: { name, people, facts: { plan, roles, standupWeek, standups, away } } }: { week: number; team: TeamToNote }) {
  const stuck = standups.filter(({ inTheWay }) => inTheWay);
  return (
    <aside aria-label={`What the platform knows about ${name}`} className="grid content-start gap-3 text-sm">
      <dl className="grid gap-3">
        <Fact name="On the team">{people.length > 0 ? people.map((person) => [person, ...roles.filter((role) => role.name === person).map(({ role }) => role)]).map(([person, ...has]) => (has.length > 0 ? `${person} (${has.join(", ")})` : person)).join(", ") : "Nobody now"}</Fact>
        {away && <Fact name={`Away in Week ${week}`}>{away.length > 0 ? list(away.map((one) => (one.excused ? `${one.name} (excused)` : one.name))) : "Nobody"}</Fact>}
        {plan && <Fact name={`Milestone of Week ${week}`}>{plan.all === 0 ? "Nothing planned" : `${plan.done} of ${plan.all} ${plan.all === 1 ? "feature" : "features"} done`}</Fact>}
        {standupWeek !== null && (
          <Fact name={`In the way, standup of Week ${standupWeek}`}>
            {stuck.length > 0 ? <ul className="grid gap-1">{stuck.map((one) => <li key={one.name}>{one.name}: {one.inTheWay}</li>)}</ul> : standups.length > 0 ? "Nothing written down" : "No standup notes yet"}
          </Fact>
        )}
      </dl>
      {standups.some(({ did, next }) => did || next) && (
        <More text="Standup notes" of={name}>
          <ul className="grid gap-2">
            {standups.map(({ name: person, did, next }) => <li key={person} className="break-words"><span className="font-medium">{person}</span>{did && <span className="block">Did: {did}</span>}{next && <span className="block">Next: {next}</span>}</li>)}
          </ul>
        </More>
      )}
    </aside>
  );
}

function Team({ userId, week, team }: { userId: string; week: number; team: TeamToNote }) {
  const { id, name, project, notes, before, followUps, plansHere } = team;
  const mine = notes.find((note) => note.mine) ?? null;
  const others = notes.filter((note) => !note.mine);
  const last = before.filter((note) => note.week === before[0]?.week);
  return (
    <AdvancementCard id={`team-${id}`} title={name}>
      <div className="grid gap-2">
        {project && <p className="break-words text-muted-foreground">{project}</p>}
        <WorryLine notes={before} team={name} />
      </div>
      <FollowUps team={name} followUps={followUps} />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="grid min-w-0 content-start gap-4">
          {others.map((note) => <NoteToRead key={note.id} note={note} />)}
          <WriteNote key={`${id} ${week} ${mine?.at ?? ""}`} userId={userId} team={{ id, name }} week={week} mine={mine} others={others.length} />
        </div>
        <Facts week={week} team={team} />
      </div>
      {last.length > 0 && (
        <More text={`What Week ${last[0]!.week} said`} of={name}>
          {last.map((note) => <NoteToRead key={note.id} note={note} />)}
        </More>
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href={`${PATH}/${id}`} className="text-link underline underline-offset-4">All notes about {name}</Link>
        {plansHere && <Link href={`/me/teams/work/${id}`} className="text-link underline underline-offset-4">The plan of {name}</Link>}
      </p>
    </AdvancementCard>
  );
}

/** Every team of a section, to write a few words about each one after class. */
export function NotesView({ userId, by, page: { sections, section, weeks, week, teams } }: { userId: string; by: NoteOrder; page: NotesPage }) {
  const missing = teams.filter(({ notes }) => notes.length === 0);
  return (
    <div className="grid max-w-5xl gap-6">
      <PageHeader back={{ href: "/me", text: "Your dashboard" }} title="Team notes" description="How worried are you about each team this week, and why?" className="pb-0" />
      <p className="max-w-prose text-muted-foreground">{STAFF_ONLY}</p>
      {section && (
        <div className="grid gap-3">
          {sections.length > 1 && <FilterLinks label="Section" options={sections.map((one) => ({ href: address(one.id, null, by), text: sectionInWords(one, sections), current: one.id === section.id }))} />}
          {weeks.length > 1 && <FilterLinks label="Week" options={weeks.map((one, at) => ({ href: address(section.id, one, by), text: at === 0 ? `${one}, now` : String(one), current: one === week }))} />}
          {teams.length > 1 && <FilterLinks label="Order" options={[{ href: address(section.id, week, "name"), text: "A to Z", current: by === "name" }, { href: address(section.id, week, "worried"), text: "Most worried first", current: by === "worried" }]} />}
        </div>
      )}
      {!section ? (
        <EmptyState title="No sections yet" body="Teams are here once their semester has a section with classes." />
      ) : week === null ? (
        <EmptyState title="No class yet" body="You can take notes from an hour before the first class." />
      ) : teams.length === 0 ? (
        <EmptyState title="No teams yet" body="They're here once this section has teams." />
      ) : (
        <>
          <p role="status" className="font-medium">{missing.length === 0 ? `Every team has a note for Week ${week}.` : `No note for Week ${week} yet: ${list(missing.map(({ name }) => name))}.`}</p>
          {(by === "worried" ? mostWorried(teams) : teams).map((team) => <Team key={team.id} userId={userId} week={week} team={team} />)}
        </>
      )}
    </div>
  );
}
