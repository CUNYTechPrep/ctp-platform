import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { PageTabs } from "@/components/ctp/page-tabs";
import { IssuesTable } from "@/components/team-plan/issues-card";
import { hasPage } from "@/lib/dashboard/pages";
import { weeksInWords } from "@/lib/team-badges/board";
import type { AnySprint, SprintBoard } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { PlanToRead, Sprints } from "../plan-view";
import { SPRINT_PAGES } from "../sprint-pages";

const HERE = "/me/sprint/teams";
const LINK = "text-link underline underline-offset-4";
/** Issue, who, due and status, in one row where there's room. */
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_9.5rem_7.5rem_6.5rem] md:gap-x-4";

const stateOf = ({ stage, coming, sprint }: SprintBoard) => (coming ? `Nobody plans Sprint ${sprint} yet.` : stage === "plan" ? "The team is still planning it." : stage === "finished" ? "Finished." : "In progress.");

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
                  <dd className="min-w-0 break-words">{role.holder ?? "Nobody now"}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </AdvancementCard>
      {!coming && (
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
      )}
    </section>
  );
}

const NOTES_ARE_FOR = "Standup notes, retros and points are only for the team, and for the TAs, instructors and staff of its track.";

/** Any team's sprint, to look at. Nothing on it can be changed, also not by whoever can change it somewhere else. */
export function AnySprintPage({ frame, teams, open }: AnySprint & { frame: DashboardFrameProps }) {
  const shown = open && ("whole" in open ? open.whole : open.board);
  const yours = teams.find(({ yours: own }) => own);
  return (
    <div>
      {hasPage(frame.pages, "/me/sprint") && <PageTabs label="Pages of the sprint" pages={SPRINT_PAGES.map(({ path, title }) => ({ url: path, title }))} current={HERE} />}
      <DashboardFrame {...frame} title="Sprint" description={shown ? [shown.name, shown.cohort].filter(Boolean).join(". ") : undefined} who={<>Anyone who&apos;s on a team in this cohort and track can open this page, and so can its TAs and instructors. Other teams see the goal, the roles and the issues. {NOTES_ARE_FOR} <Link href="/docs/your-team#what-other-teams-see" className={LINK}>What other teams see</Link></>}>
        {teams.length > 0 && <Choice label="Teams" of={teams.map(({ id, name, yours: own }) => ({ href: `${HERE}?${new URLSearchParams({ team: id })}`, text: own ? `${name} (yours)` : name, here: id === shown?.id }))} />}
        {!open || !shown ? (
          <EmptyState title="No team plans here yet" body="Their sprints are here once they do." />
        ) : "whole" in open ? (
          <PlanToRead team={open.whole} base={HERE} kept={{ team: shown.id }} />
        ) : (
          <>
            {shown.id === yours?.id && <p>This is what other teams see of your sprint.</p>}
            <Sprints base={HERE} team={open.board} kept={{ team: shown.id }} />
            <Board board={open.board} />
          </>
        )}
      </DashboardFrame>
    </div>
  );
}
