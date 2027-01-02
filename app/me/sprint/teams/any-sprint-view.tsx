import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { PageTabs } from "@/components/ctp/page-tabs";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { IssuesTable } from "@/components/team-plan/issues-card";
import { weeksInWords } from "@/lib/team-badges/board";
import { sprintTabs } from "@/lib/team-plan/pages";
import type { AnySprint, BoardIssue, SprintBoard } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { PlanToRead, Sprints } from "../plan-view";

const HERE = "/me/sprint/teams";
const LINK = "text-link underline underline-offset-4";
/** Issue, who, due and status, in one row where there's room. */
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_9.5rem_7.5rem_6.5rem] md:gap-x-4";

const stateOf = ({ stage, coming, sprint }: SprintBoard) => (coming ? `Nobody plans Sprint ${sprint} yet.` : stage === "plan" ? "The team is still planning it." : stage === "finished" ? "Finished." : "In progress.");

/** What a sprint has in it, and what's closed. */
function Issues({ id, issues, isPrivate = false }: { id: string; issues: BoardIssue[] | null; isPrivate?: boolean }) {
  return (
    <AdvancementCard id={`issues-${id}`} title="Issues" wide>
      {issues === null ? (
        <p>{isPrivate ? "Their repo is private, so their issues stay with the team." : "Their repo doesn't have CTP's GitHub app, so there are no issues here."}</p>
      ) : issues.length === 0 ? (
        <p className="text-muted-foreground">Nothing is planned.</p>
      ) : (
        <>
          <p>{issues.filter(({ done }) => done).length} of {issues.length} done.</p>
          <IssuesTable
            label="Issues of this sprint"
            columns={COLUMNS}
            hasSizes={false}
            notes={() => []}
            issues={issues.map(({ who, done, kind, ...issue }) => ({ ...issue, ...(kind && { kind }), done, is: done ? "done" : "open", who: who.map((one) => ({ member: null, name: one })), nobody: who.length === 0, size: null, late: false, pulls: [], waitsFor: [], holdsUp: [] }))}
          />
        </>
      )}
    </AdvancementCard>
  );
}

/** What a team's sprint is about and who does what, for people on other teams. */
function Board({ board }: { board: SprintBoard }) {
  const { id, name, project, sprint, weeks, coming, goal, roles, issues, isPrivate } = board;
  return (
    <section aria-label={name} className="grid gap-8">
      <AdvancementCard id={`goal-${id}`} title={`Sprint ${sprint}, ${weeksInWords(weeks)}`}>
        {project && <p className="break-words text-muted-foreground">{project}</p>}
        <p>{stateOf(board)}</p>
        {!coming && (
          <>
            <p className="text-lg break-words whitespace-pre-wrap">{goal || <span className="text-muted-foreground">No goal is written down.</span>}</p>
            <dl aria-label="Roles" className="flex flex-wrap gap-x-6 gap-y-1">
              {roles.map((role) => (
                <div key={role.id} className="flex gap-1.5">
                  <dt className="text-muted-foreground">{role.name}</dt>
                  <dd className="min-w-0 break-words">{role.holder ?? (board.stage === "plan" ? "Nobody yet" : "Nobody now")}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </AdvancementCard>
      {!coming && <Issues id={id} issues={issues} isPrivate={isPrivate} />}
    </section>
  );
}

const NOTES_ARE_FOR = "Standup notes, retros and points are only for the team, and for the TAs, instructors and staff of its track.";

/** Any team's sprint, to look at. Nothing on it can be changed, also not by whoever can change it somewhere else. */
export function AnySprintPage({ frame, teams, open, missing = false, own }: AnySprint & { frame: DashboardFrameProps; /** For the way to the pages of their own sprint. Null for someone without a team that plans here: this is the only page under Sprint for them. */ own: { /** For someone who plans with more than one. */ team: string | null; shares: boolean } | null }) {
  const shown = open && ("whole" in open ? open.whole : open.board);
  const isYours = teams.some(({ id, yours }) => yours && id === shown?.id);
  const sprint = shown?.sprint ?? null;
  const pick = teams.length > 0 && <Choice label="Teams" of={teams.map(({ id, name, yours }) => ({ href: `${HERE}?${new URLSearchParams({ ...(sprint && { sprint: String(sprint) }), team: id })}`, text: yours ? `${name} (yours)` : name, here: id === shown?.id }))} />;
  return (
    <DashboardFrame {...frame} title={shown && !isYours ? `Sprint of ${shown.name}` : "Sprint"} description={shown ? [isYours && shown.name, shown.cohort].filter(Boolean).join(". ") : undefined} who={null}>
      {/* The sprint is for every page in the row, and the team only for this one. */}
      <div className="grid gap-4">
        {!own && pick}
        {shown && <Sprints base={HERE} team={shown} kept={{ team: shown.id }} />}
        {own && <PageTabs inPage label="Pages of the sprint" {...sprintTabs({ here: "teams", sprint, ...own })} />}
      </div>
      {own && pick}
      <WhoSeesIt quiet open>Anyone who&apos;s on a team in this cohort and track can open this page, and so can its TAs and instructors. Other teams see the goal, the roles and the issues. {NOTES_ARE_FOR} <Link href="/docs/your-team#what-other-teams-see" className={LINK}>What other teams see</Link></WhoSeesIt>
      {missing && shown && <p>There&apos;s no sprint here for the team in that link, so this is the one of {shown.name}.</p>}
      {!open || !shown ? (
        <EmptyState title="No team plans here yet" body="Their sprints are here once they do." />
      ) : "whole" in open ? (
        <>
          {open.whole.notesHere && <p><Link href={`/me/teams/work/${encodeURIComponent(shown.id)}`} className={LINK}>Notes about {shown.name}</Link> are under Teams.</p>}
          <PlanToRead team={open.whole} base={HERE} kept={{ team: shown.id }} picks={false} />
          {open.issues && <Issues id={shown.id} issues={open.issues} />}
        </>
      ) : (
        <>
          {isYours && <p>This is what other teams see of your sprint.</p>}
          <Board board={open.board} />
        </>
      )}
    </DashboardFrame>
  );
}
