import type { ReactNode } from "react";
import { Eye, Lock } from "lucide-react";
import Link from "next/link";

import { NotesToRead } from "@/components/advancement/notes-to-read";
import { WriteNote } from "@/components/advancement/write-note";
import { TowardNextLevel } from "@/components/advancement/toward-next";
import { VersionBefore } from "@/components/advancement/changed-claim";
import { GiveFeedback } from "@/components/advancement/give-feedback";
import { AdvancementCard, More, READING } from "@/components/advancement/card";
import { KudosGiven } from "@/components/advancement/evidence";
import { KudosList } from "@/components/advancement/kudos-list";
import { eachPart, PartAtLevels, PartsOf, RubricRows } from "@/components/advancement/rubric";
import { WeekTable } from "@/components/advancement/week-table";
import { HelpIcon } from "@/components/ctp/help-icon";
import { RoleResults } from "@/components/team-plan/role-results";
import { StandupsBySprint } from "@/components/standup/standup-to-read";
import { NoteList } from "@/components/team-notes/notes-to-read";
import { FellowBadges } from "@/components/ctp/fellow-badges";
import { OnThisPage } from "@/components/ctp/on-this-page";
import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { ClaimList, ClaimToRead } from "@/components/homework/entry-box";
import { FilterLinks } from "@/components/homework/filter-links";
import { HelpUseSection } from "@/components/homework/help-use";
import { HomeworkFeed } from "@/components/homework/homework-feed";
import { KudosToRead } from "@/components/homework/kudos-box";
import { Button } from "@/components/ui/button";
import type { EntrySemester } from "@/lib/badges/advocacy";
import { answeredVersion } from "@/lib/badges/claim-history";
import { changeInWords } from "@/lib/badges/new-words";
import { badgesForStaff, goesFor, levelLabel, LEVELS, type Level } from "@/lib/badges/badges";
import { fellowHref, fellowsHref, type BadgeFilters, type EntryOrder } from "@/lib/badges/filters";
import { usesLadder } from "@/lib/badges/ladder";
import type { FellowToRead } from "@/lib/badges/service";
import { entriesInWords } from "@/lib/badges/standing";
import { semesterInWords } from "@/lib/badges/weeks";
import { DIMENSIONS, type Dimension } from "@/lib/homework/entry";
import type { PrivateParts } from "@/lib/people/private-page";
import { TRACK_LABELS } from "@/lib/permissions";
import { NO_NAME } from "@/lib/profiles/name";
import { cn } from "@/lib/utils";

import { ChangeBadges } from "../change-badges";
import { DecideRole } from "../decide-role";
import { ExcuseOldWork } from "../excuse-old-work";
import { longDay } from "@/lib/homework/weeks";

type Row = { id: string; week: number; children: ReactNode };

/** One week of something, with the week in front. */
function Weeks({ rows }: { rows: Row[] }) {
  return (
    <ul className="divide-y divide-border">
      {rows.map(({ id, week, children }) => (
        <li key={id} className="grid gap-1 py-4 sm:grid-cols-[5rem_1fr] sm:gap-4">
          <p className="font-semibold">Week {week}</p>
          <div className="min-w-0">{children}</div>
        </li>
      ))}
    </ul>
  );
}

/** The newest week, and the ones before it folded away. */
function NewestFirst({ rows: [newest, ...older] }: { rows: Row[] }) {
  if (!newest) return null;
  return (
    <div className="grid gap-2">
      <Weeks rows={[newest]} />
      {older.length > 0 && (
        <More text={older.length === 1 ? `Show Week ${older[0]!.week}` : `Show the ${older.length} weeks before`}>
          <Weeks rows={older} />
        </More>
      )}
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-1">
      <h4 className="font-heading text-lg font-semibold">{title}</h4>
      {children}
    </section>
  );
}

/** The buttons under one part of an entry. */
const feedbackOn = (entry: EntrySemester["entries"][number], { id, name }: { id: Dimension; name: string }, who: string, at: Level) => {
  const { submissionId, week, claims, feedback, checks } = entry;
  const last = answerBefore(entry, id);
  const before = last && (
    <>
      <p className="text-sm text-muted-foreground">{changeInWords(last, claims[id], longDay)}</p>
      <VersionBefore claims={claims} part={id} by={who} version={answeredVersion(entry.rounds![id], null)} />
    </>
  );
  return <GiveFeedback key={id} submissionId={submissionId} who={who} part={id} about={`${name}, Week ${week}`} goesFor={goesFor(at)} empty={claims[id].text.trim() === ""} check={checks?.[id]} before={before} state={feedback[id]} />;
};
/** The last answer to a part that changed since. Null when there's nothing to compare. */
const answerBefore = ({ feedback, rounds }: EntrySemester["entries"][number], id: Dimension) => (feedback[id].feedback?.changed ? (rounds?.[id].at(-1) ?? null) : null);

function Entries({ entries, by, name, level, ladder }: { entries: EntrySemester["entries"]; by: EntryOrder; name: string; level: Level; /** Their track has the ladder. */ ladder: boolean }) {
  const asks = !ladder ? undefined : eachPart((part) => <PartAtLevels part={part} level={level} />);
  if (by === "week") return <NewestFirst rows={entries.map((entry) => ({ id: entry.submissionId, week: entry.week, children: <ClaimList claims={entry.claims} by={name} asks={asks} before={Object.fromEntries(DIMENSIONS.map(({ id }) => [id, answerBefore(entry, id)?.claim]))} feedback={Object.fromEntries(DIMENSIONS.map((part) => [part.id, feedbackOn(entry, part, name, level)]))} /> }))} />;
  return (
    <>
      {DIMENSIONS.map(({ id, name: part }) => (
        <Part key={id} title={part}>
          {asks?.[id]}
          <Weeks
            rows={entries.map((entry) => ({
              id: entry.submissionId,
              week: entry.week,
              children: (
                <div className="grid gap-2">
                  <ClaimToRead claims={entry.claims} dimension={id} by={name} before={answerBefore(entry, id)?.claim} />
                  {feedbackOn(entry, { id, name: part }, name, level)}
                </div>
              ),
            }))}
          />
        </Part>
      ))}
      <Part title="Who helped them">
        <Weeks rows={entries.map(({ submissionId, week, claims }) => ({ id: submissionId, week, children: <KudosToRead kudos={claims.kudos} /> }))} />
      </Part>
    </>
  );
}

/** A fellow's advancement page, for whoever decides about their level. It shows what they wrote and counts what came in, and scores nothing. */
export function FellowView({ fellow, filters, by, profileId = null, parts = null, hidden = false, now }: { fellow: FellowToRead; filters: BadgeFilters; by: EntryOrder; /** Of a profile that the reader can open. */ profileId?: string | null; /** Their homework and AI help, each only for someone it's for. */ parts?: PrivateParts | null; /** Their instructor is looking, and their profile is private. */ hidden?: boolean; now: Date }) {
  const name = fellow.name.trim() || fellow.githubLogin || NO_NAME;
  const isFellow = fellow.roles.includes("FELLOW");
  const ladder = isFellow && fellow.tracks.some(usesLadder);
  const up = LEVELS.find((level) => level === fellow.badges.level + 1);
  const about = [fellow.entries?.section, fellow.githubLogin, ...fellow.tracks.map((track) => TRACK_LABELS[track]), ...fellow.cohorts].filter(Boolean);
  const since = fellow.badges.level > 1 ? ` since ${name} moved up` : "";
  const kudos = fellow.semesters.flatMap(({ thanks }) => thanks);
  const written = fellow.semesters.filter(({ entries }) => entries.length > 0);
  return (
    <div className={cn("flex flex-col gap-6", READING)}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-foreground px-5 py-3 text-background">
        <Eye className="size-5 shrink-0" aria-hidden="true" />
        <strong className="font-heading text-lg font-semibold">Staff view</strong>
        <span>You&apos;re looking at {name}&apos;s page.</span>
      </p>
      <PageHeader
        title={name}
        description={about.join(" · ")}
        className="pb-0"
        back={{ href: fellowsHref(filters), text: "Fellows" }}
        actions={profileId && <Button asChild variant="outline"><Link href={`/people/${profileId}`}>See their profile</Link></Button>}
      />
      <WhoSeesIt open quiet>{name} has these parts on their own page too{fellow.teamNotes.length > 0 && ", apart from Their team lately"}. Their AI chats aren&apos;t here, only the turns they picked for an entry.</WhoSeesIt>
      {parts && (
        <OnThisPage parts={[["level", "Level"], ["self-advocacy", "Self-advocacy"], ...(parts.homework ? [["homework-feed", "Homework"] as const] : []), ...(parts.helpUse ? [["ai-help", "AI help"] as const] : [])]} />
      )}

      {fellow.checkIns.length > 0 && (
        <AdvancementCard id="check-in" title="Worth a check-in" who="Only instructors of this track">
          <ul className="grid gap-1">
            {fellow.checkIns.map((why) => (
              <li key={why}>{why}</li>
            ))}
          </ul>
        </AdvancementCard>
      )}

      <AdvancementCard id="level" title="Level and badges">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <FellowBadges badges={badgesForStaff(fellow.badges)} />
          <div className="grid max-w-sm gap-3">
            <p>The page counts what&apos;s there. It doesn&apos;t score anyone or suggest a level, so the call is yours.</p>
            <div className="flex flex-wrap items-center gap-2">
              {isFellow && up && <ChangeBadges userId={fellow.id} name={name} badges={fellow.badges} isFellow moveTo={up} />}
              <ChangeBadges userId={fellow.id} name={name} badges={fellow.badges} isFellow={isFellow} />
              <HelpIcon about="reviewing a promotion" />
            </div>
          </div>
        </div>
        {isFellow && fellow.toward && <TowardNextLevel toward={fellow.toward} unread={fellow.unread} name={name} />}
        {ladder && <RubricRows level={fellow.badges.level} />}
      </AdvancementCard>

      {fellow.roleResults.length > 0 && (
        <AdvancementCard id="role-badges" title="Role badges">
          <p>Whether they met what each role asks for is counted from GitHub. Nobody gets the badge until you give it.</p>
          <RoleResults
            results={fellow.roleResults}
            decide={({ teamId, sprint, role, is, given, declined = false, has }) => isFellow && !given && !has && <DecideRole key={`${teamId} ${sprint} ${role}`} userId={fellow.id} name={name} teamId={teamId} sprint={sprint} role={role} met={is === "met"} declined={declined} />}
          />
        </AdvancementCard>
      )}

      {fellow.teamNotes.length > 0 && (
        <AdvancementCard id="team-notes" title="Their team lately" who="Only TAs, instructors and staff of this track. Fellows never see it">
          <p>
            What you and your colleagues wrote about the team{since}. The number is about the team, so it doesn&apos;t count for or against anyone&apos;s level.
            {ladder && fellow.badges.level === 3 && (
              <>
                {" "}Helping a team like this is what FE4 is about: <a href="#what-levels-ask" className="text-link underline underline-offset-4">what FE4 asks for</a>.
              </>
            )}
          </p>
          <NoteList notes={fellow.teamNotes.slice(0, 3)} />
          {fellow.teamNotes.length > 3 && (
            <More text={`Show the ${fellow.teamNotes.length === 4 ? "one" : `${fellow.teamNotes.length - 3}`} before`} of="those notes">
              <NoteList notes={fellow.teamNotes.slice(3)} />
            </More>
          )}
        </AdvancementCard>
      )}

      {(fellow.write || fellow.notes.length > 0) && (
        <AdvancementCard id="notes" title="After each sprint" who={`${name} once it's sent, their instructors and staff`}>
          {fellow.write && (
            <WriteNote
              key={`${fellow.id} ${fellow.write.sprint}`}
              userId={fellow.id}
              name={name}
              write={fellow.write}
              sent={fellow.notes.find((note) => note.semesterId === fellow.write!.semesterId && note.sprint === fellow.write!.sprint) ?? null}
              beside={
                <>
                  <PartsOf level={4} />
                  {fellow.teamNotes[0] && (
                    <section aria-label="The newest note about their team" className="grid gap-1 text-sm">
                      <p className="text-muted-foreground">The newest note about their team. {name} doesn&apos;t see it, so say it in your own words.</p>
                      <NoteList notes={fellow.teamNotes.slice(0, 1)} />
                    </section>
                  )}
                </>
              }
            />
          )}
          <NotesToRead notes={fellow.notes.filter((note) => note.sprint !== fellow.write?.sprint)} />
        </AdvancementCard>
      )}

      {fellow.entries && (
        <AdvancementCard id="weeks" title="Week by week" wide>
          <WeekTable weeks={fellow.weeks} classes={fellow.classes} />
          <p>{semesterInWords(fellow.weeks)}</p>
          {isFellow && fellow.late && (fellow.late.weeks.length > 0 || fellow.late.given > 0) && <ExcuseOldWork userId={fellow.id} name={name} late={fellow.late} />}
          {!parts?.homework && (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{hidden ? <>You can&apos;t open their profile, so their homework isn&apos;t on this page. It&apos;s in <Link href="/homework/review" className="text-link underline underline-offset-4">Who turned in what</Link>.</> : "Only TAs and instructors can open the homework itself."}</span>
            </p>
          )}
        </AdvancementCard>
      )}

      {fellow.standups.length > 0 && (
        <AdvancementCard id="standups" title="Standup notes">
          <StandupsBySprint sprints={fellow.standups} name={name} />
        </AdvancementCard>
      )}

      <AdvancementCard id="kudos" title="Kudos for helping">
        <KudosList kudos={kudos} about={name} />
        <KudosGiven gave={fellow.gave} about={name} />
      </AdvancementCard>

      <AdvancementCard id="self-advocacy" title="Self-advocacy">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{fellow.entries ? `${entriesInWords(fellow.entries)}.` : written.length === 0 ? "Nothing is turned in." : ""}</p>
          {written.length > 0 && (
            <FilterLinks label="Entries" options={[{ href: fellowHref(fellow.id, filters, "part"), text: "By part", current: by === "part" }, { href: fellowHref(fellow.id, filters, "week"), text: "By week", current: by === "week" }]} />
          )}
        </div>
        {written.length > 0 && <div className="flex items-start gap-1 text-muted-foreground"><p>What you accept counts for {levelLabel(goesFor(fellow.badges.level))}. {name} sees a check mark with that level, and your notes.</p><HelpIcon about="what counts for a level" className="-mt-1.5" /></div>}
        {written.length === 0 && fellow.entries && <p className="text-muted-foreground">What they turn in as self-advocacy goes here.</p>}
        {written.map(({ semesterId, name: semester, track, entries }) => (
          <section key={`${semesterId} ${track}`} aria-label={`Self-advocacy, ${semester}`} className="grid gap-4">
            <h3 className="font-heading text-lg font-semibold">
              {semester}
              {written.filter((one) => one.semesterId === semesterId).length > 1 && ` (${track})`}
            </h3>
            <Entries entries={entries} by={by} name={name} level={fellow.badges.level} ladder={ladder} />
          </section>
        ))}
      </AdvancementCard>

      {parts?.homework && <HomeworkFeed feed={parts.homework} />}
      {parts?.helpUse && <HelpUseSection use={parts.helpUse} now={now} />}

      {(fellow.previous || fellow.next) && (
        <nav aria-label="Other fellows" className="flex flex-wrap items-center justify-between gap-3">
          {fellow.previous ? (
            <Button asChild variant="outline">
              <Link href={fellowHref(fellow.previous.id, filters, by)} rel="prev">
                Previous: {fellow.previous.name}
              </Link>
            </Button>
          ) : (
            <span />
          )}
          {fellow.next && (
            <Button asChild variant="outline">
              <Link href={fellowHref(fellow.next.id, filters, by)} rel="next">
                Next: {fellow.next.name}
              </Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
