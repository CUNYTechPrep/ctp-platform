import Link from "next/link";

import { PartnerNotice } from "@/components/ctp/partner-notice";
import { RoleBadges } from "@/components/ctp/role-badge";
import { PageHeader } from "@/components/ctp/page-header";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { AgentLogs } from "@/components/homework/agent-logs";
import { HelpUseSection } from "@/components/homework/help-use";
import { HomeworkFeed } from "@/components/homework/homework-feed";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { HelpUse } from "@/lib/ai/help-use";
import type { BadgeToSee } from "@/lib/badges/badges";
import type { RoleCard } from "@/lib/dashboard/role-cards";
import type { AgentLogsFor } from "@/lib/homework/agent-logs";
import type { HomeworkFeed as Feed } from "@/lib/homework/feed";
import type { Role } from "@/lib/roles";
import type { OwnTeam } from "@/lib/teams/service";

import { BadgeSwitches } from "./badge-switches";
import { OwnTeams } from "./own-teams";

export type DashboardViewProps = {
  name: string;
  email: string;
  avatarSrc: string | null;
  roles: readonly Role[];
  /** How they sign in, in words. Null for an account that can't. */
  signIn: string | null;
  publicId: string;
  cards: RoleCard[];
  /** All of theirs, also the ones others don't see. */
  badges: BadgeToSee[];
  /** The next three only for a fellow in a section. */
  homework: Feed | null;
  agentLogs: AgentLogsFor | null;
  helpUse: HelpUse | null;
  /** An EPL partner owns the backend their key uses. */
  /** The teams they're on. */
  teams?: OwnTeam[];
  partnerNotice?: { since: string | null; named: boolean } | null;
  now: Date;
};

/** Everything that's private to the person who's signed in. What others see of them is on their profile. */
export function DashboardView({ name, email, avatarSrc, roles, signIn, publicId, cards, badges, homework, agentLogs, helpUse, partnerNotice, teams = [], now }: DashboardViewProps) {
  const parts = [
    ...(teams.length > 0 ? [{ href: "#teams", text: teams.length === 1 ? "Your team" : "Your teams" }] : []),
    ...(homework ? [{ href: "#homework-feed", text: "Homework" }] : []),
    ...(helpUse ? [{ href: "#ai-help", text: "Your AI help" }] : []),
    ...(agentLogs ? [{ href: "#agent-logs", text: "Your agent logs" }] : []),
    ...(badges.length > 0 ? [{ href: "#badges", text: "Badges" }] : []),
  ];
  return (
    <div className="flex flex-col gap-8">
      <div>
        <PageHeader
          title="Your dashboard"
          actions={
            <>
              <Button asChild variant="outline">
                <Link href={`/people/${publicId}`}>See your profile</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/me/profile">Edit your profile</Link>
              </Button>
            </>
          }
        />
        <WhoSeesIt>Only you can open this page. What other people see about you is on your profile.</WhoSeesIt>
      </div>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Your account</h2>
            </CardTitle>
            {signIn && <CardDescription>{signIn}</CardDescription>}
          </CardHeader>
          <CardContent className="flex items-center gap-4">
            <UserAvatar name={name} image={avatarSrc} size="lg" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium break-words">{name}</p>
              <p className="text-sm break-all text-muted-foreground">{email}</p>
              <RoleBadges roles={roles} />
            </div>
          </CardContent>
        </Card>
        {cards.map(({ key, title, about, links }) => (
          <Card key={key}>
            <CardHeader>
              <CardTitle>
                <h2>{title}</h2>
              </CardTitle>
              <CardDescription>{about}</CardDescription>
            </CardHeader>
            {links.length > 0 && (
              <CardFooter className="mt-auto flex flex-wrap gap-2">
                {links.map(({ href, text }) => (
                  <Button key={href} asChild size="sm" variant="secondary">
                    <Link href={href}>{text}</Link>
                  </Button>
                ))}
              </CardFooter>
            )}
          </Card>
        ))}
      </div>

      {parts.length > 1 && (
        <nav aria-label="On this page" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {parts.map(({ href, text }) => (
            <a key={href} href={href} className="text-link underline underline-offset-4">
              {text}
            </a>
          ))}
        </nav>
      )}

      {teams.length > 0 && <OwnTeams teams={teams} />}
      {homework && <HomeworkFeed feed={homework} />}
      {partnerNotice && <PartnerNotice {...partnerNotice} />}
      {helpUse && <HelpUseSection use={helpUse} now={now} />}
      {agentLogs && <AgentLogs logs={agentLogs} />}
      {badges.length > 0 && (
        <section aria-labelledby="badges" className="grid max-w-3xl gap-3">
          <div>
            <h2 id="badges" className="scroll-mt-20 font-heading text-xl font-semibold">
              Badges
            </h2>
            <p className="text-sm text-muted-foreground">Turn on the ones your profile shows. Everyone who can see your profile sees them then. This saves right away.</p>
          </div>
          <BadgeSwitches badges={badges} />
        </section>
      )}
    </div>
  );
}
