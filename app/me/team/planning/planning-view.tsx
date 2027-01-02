import Link from "next/link";

import type { BoardPage } from "@/lib/brainstorm/shapes";

import { Choice } from "../../teams/choice";
import { TeamFrame, type TeamPageProps } from "../team-view";
import { Board } from "./board";

const LINK = "text-link underline underline-offset-4";

/** The team's board for a sprint. One of them can share their screen with it, and everyone else sees the same on their own. */
export function PlanningPage({ board, canPublish = false, ...page }: TeamPageProps & { /** Null when no sprint is open to plan. */ board: BoardPage | null; /** This site can put a board on GitHub. */ canPublish?: boolean }) {
  const { team } = page;
  const at = (path: string, sprint?: number) => `${path}?${new URLSearchParams({ team: team.id, ...(sprint && { sprint: String(sprint) }) })}`;
  if (!board) return <TeamFrame {...page} page="planning" who="Everyone on your team sees the board. CTP staff have no page with it."><p>{page.teams.length > 1 ? `${team.name} has no sprint to plan right now.` : "There's no sprint to plan right now."} A team plans each one in the class where it starts.</p></TeamFrame>;
  return (
    <TeamFrame
      {...page}
      wide
      page="planning"
      who={
        <>
          Everyone on {board.name} sees this board. CTP staff have no page with it. The AI gets the board and your ideas, without names, and CTP may be able to read that in the account of its AI.{" "}
          {board.shares.length > 0 && `You and the AI also get the titles of issues that ${new Intl.ListFormat("en").format(board.shares)} planned. `}
          <Link href="/docs/planning#who-sees-it" className={LINK}>Who sees what</Link>
        </>
      }
    >
      {board.sprints.length > 1 && <Choice label="Sprints" of={board.sprints.map((sprint) => ({ href: at("/me/team/planning", sprint), text: `Sprint ${sprint}`, here: sprint === board.sprint }))} />}
      <div className="grid max-w-3xl gap-2">
        <h2 className="font-heading text-xl font-semibold">Work out Sprint {board.sprint}</h2>
        <p>Collect ideas together, turn them into cards, and say who does what by when. The goal, the roles and the start are in <Link href={at("/me/team/plan", board.sprint)} className={LINK}>the plan of the sprint</Link>.</p>
        <p className="text-lg break-words">{board.northStar ? <><span className="text-muted-foreground">North Star:</span> {board.northStar}</> : <>Your team has no North Star yet. <Link href={at("/me/team")} className={LINK}>Write one first</Link>, so everyone knows what matters.</>}</p>
      </div>
      <Board key={`${board.teamId} ${board.sprint}`} first={board} canPublish={canPublish} />
    </TeamFrame>
  );
}
