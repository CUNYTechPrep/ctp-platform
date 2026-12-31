import Link from "next/link";

import type { BoardPage } from "@/lib/brainstorm/shapes";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { Board } from "./board";

const PATH = "/me/team/brainstorm";
const LINK = "text-link underline underline-offset-4";

/** The team's board for a sprint. One of them can share their screen with it, and everyone else sees the same on their own. */
export function BrainstormView({ frame, teams, here = null, page, canPublish = false }: { frame: DashboardFrameProps; teams: { id: string; name: string }[]; /** The one that's open. */ here?: string | null; /** Null when no sprint is open to plan. */ page: BoardPage | null; /** This site can put a board on GitHub. */ canPublish?: boolean }) {
  const title = page ? `Brainstorm Sprint ${page.sprint}` : "Brainstorm";
  const own = page?.teamId ?? here;
  const address = (team: string, sprint?: number) => `${PATH}?${new URLSearchParams({ team, ...(sprint && { sprint: String(sprint) }) })}`;
  const choice = teams.length > 1 && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: address(id), text: name, here: id === own }))} />;
  const back = own ? `/me/team?${new URLSearchParams({ team: own })}` : "/me/team";
  if (!page) return <DashboardFrame {...frame} title={title} back={{ href: back, text: "Your team" }}>{choice}<p>{teams.length > 1 ? `${teams.find(({ id }) => id === here)?.name ?? "This team"} has no sprint to plan right now.` : "There's no sprint to plan right now."} A team plans each one in the class where it starts.</p></DashboardFrame>;
  return (
    <DashboardFrame
      {...frame}
      wide
      title={title}
      description={`Collect ideas with ${page.name}, turn them into cards, and say who does what by when.`}
      back={{ href: back, text: "Your team" }}
      who={
        <>
          Everyone on {page.name} sees this board. CTP staff have no page with it. The AI gets the board and your ideas, without names, and CTP may be able to read that in the account of its AI.{" "}
          {page.shares.length > 0 && `You and the AI also get the titles of issues that ${new Intl.ListFormat("en").format(page.shares)} planned. `}
          <Link href="/docs/brainstorm#who-sees-it" className={LINK}>Who sees what</Link>
        </>
      }
    >
      {choice}
      {page.sprints.length > 1 && <Choice label="Sprints" of={page.sprints.map((sprint) => ({ href: address(page.teamId, sprint), text: `Sprint ${sprint}`, here: sprint === page.sprint }))} />}
      <p className="max-w-3xl text-lg break-words">{page.northStar ? <><span className="text-muted-foreground">North Star:</span> {page.northStar}</> : <>Your team has no North Star yet. <Link href={back} className={LINK}>Write one first</Link>, so everyone knows what matters.</>}</p>
      <Board key={`${page.teamId} ${page.sprint}`} first={page} canPublish={canPublish} />
    </DashboardFrame>
  );
}
