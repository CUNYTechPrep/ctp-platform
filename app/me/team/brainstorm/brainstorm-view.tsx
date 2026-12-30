import Link from "next/link";

import type { Brainstorm } from "@/lib/brainstorm/shapes";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { Session } from "./session";

const PATH = "/me/team/brainstorm";

/** Work out a feature with the AI. Everyone has a chat of their own, and only their browser keeps it. Whoever looks after the AI account may be able to read it there, so the page never says that only they see it. */
export function BrainstormView({ frame, teams, page, userId }: { frame: DashboardFrameProps; teams: { id: string; name: string }[]; page: Brainstorm; userId: string }) {
  return (
    <DashboardFrame
      {...frame}
      wide
      title="Brainstorm"
      description={`Work out the next feature of ${page.name} with the AI, and turn it into an issue.`}
      back={{ href: "/me/team/plan", text: "Team plan" }}
      who={
        <>
          The platform doesn&apos;t show your chat to anyone else. It stays on this device, in this browser, until you start over, sign out or stay away for 30 days. We don&apos;t save it, but CTP may be able to read it in the account of its AI.{" "}
          {page.shares.length > 0 && `You and the AI also get the titles of issues that ${new Intl.ListFormat("en").format(page.shares)} planned. `}
          <Link href="/docs/brainstorm#who-sees-it" className="text-link underline underline-offset-4">Who sees what</Link>
        </>
      }
    >
      {teams.length > 1 && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: `${PATH}?team=${encodeURIComponent(id)}`, text: name, here: id === page.id }))} />}
      <p className="max-w-3xl text-lg break-words">{page.northStar ? <><span className="text-muted-foreground">North Star:</span> {page.northStar}</> : <>Your team has no North Star yet. <Link href="/me/team/plan" className="text-link underline underline-offset-4">Write one first</Link>, so the AI knows what matters to you.</>}</p>
      <Session key={`${userId} ${page.id}`} page={page} userId={userId} />
    </DashboardFrame>
  );
}
