import Link from "next/link";

import { FellowBadges } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { AgentLogs } from "@/components/homework/agent-logs";
import { PartnerNotice } from "@/components/ctp/partner-notice";
import { HelpUseSection } from "@/components/homework/help-use";
import { HomeworkFeed } from "@/components/homework/homework-feed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BadgeToSee } from "@/lib/badges/badges";
import type { HelpUse } from "@/lib/ai/help-use";
import type { AgentLogsFor } from "@/lib/homework/agent-logs";
import type { HomeworkFeed as Feed } from "@/lib/homework/feed";
import type { Role } from "@/lib/roles";

export type PublicProfileViewProps = {
  name: string;
  roles: readonly Role[];
  headline: string | null;
  pronouns: string | null;
  location: string | null;
  bio: string | null;
  avatarSrc: string | null;
  skills: string[];
  /** Only http(s) links, already filtered by the page. */
  links: { label: string; href: string }[];
  cohorts: { key: string; name: string; detail: string }[];
  organizations: { key: string; name: string; detail: string }[];
  isOwner: boolean;
  /** Only the ones this viewer may see. */
  badges: BadgeToSee[];
  /** Owner only: a short description of who can see the profile. */
  visibilityNote: string | null;
  /** Only for a fellow's profile, and only for that fellow and the people who read their work. */
  homework: Feed | null;
  /** Null for everyone but this fellow and staff. */
  helpUse: HelpUse | null;
  /** Only for themselves: the EPL partner who pays for their key can see their name. */
  partnerNotice?: { since: string | null } | null;
  /** Only for a fellow on their own profile. */
  agentLogs: AgentLogsFor | null;
};

// The public profile's content. The page does the access check and loads the row;
// this component only shows the values it is given (also used in Storybook).
export function PublicProfileView({
  name,
  roles,
  headline,
  pronouns,
  location,
  bio,
  avatarSrc,
  skills,
  links,
  cohorts,
  organizations,
  isOwner,
  badges,
  visibilityNote,
  homework,
  helpUse,
  partnerNotice,
  agentLogs,
}: PublicProfileViewProps) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={name}
        description={headline ?? undefined}
        actions={
          isOwner ? (
            <Button asChild variant="outline">
              <Link href="/me/profile">Edit your profile</Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-4">
              <UserAvatar name={name} image={avatarSrc} size="xl" />
              <div className="flex flex-col gap-2">
                <RoleBadges roles={roles} />
                <p className="text-sm text-muted-foreground">
                  {[pronouns, location].filter(Boolean).join(" · ") || "No pronouns or location added"}
                </p>
              </div>
            </div>
            {badges.length > 0 ? (
              <section aria-labelledby="badges-heading" className="flex flex-col gap-3">
                <h2 id="badges-heading" className="font-heading text-base font-semibold">Badges</h2>
                <FellowBadges badges={badges} />
                {badges.some(({ shown }) => !shown) ? <p className="text-sm text-muted-foreground">You choose which ones others see when you edit your profile.</p> : null}
              </section>
            ) : null}
            {bio ? <p className="whitespace-pre-line text-pretty">{bio}</p> : <p className="text-muted-foreground">No bio yet.</p>}
            {skills.length > 0 ? (
              <section aria-labelledby="skills-heading" className="flex flex-col gap-2">
                <h2 id="skills-heading" className="font-heading text-base font-semibold">Skills</h2>
                <ul className="flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <li key={skill}>
                      <Badge variant="secondary">{skill}</Badge>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {links.length > 0 ? (
              <section aria-labelledby="links-heading" className="flex flex-col gap-2">
                <h2 id="links-heading" className="font-heading text-base font-semibold">Links</h2>
                <ul className="flex flex-col gap-1 text-sm">
                  {links.map((link) => (
                    <li key={link.label}>
                      <a href={link.href} className="text-link underline-offset-4 hover:underline" rel="noopener noreferrer nofollow">
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cohorts and organizations</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            {cohorts.length === 0 && organizations.length === 0 ? (
              <p className="text-muted-foreground">No cohort or organization on record.</p>
            ) : null}
            {cohorts.map((item) => (
              <div key={item.key}>
                <p className="font-medium">{item.name}</p>
                <p className="text-muted-foreground">{item.detail}</p>
              </div>
            ))}
            {organizations.map((item) => (
              <div key={item.key}>
                <p className="font-medium">{item.name}</p>
                <p className="text-muted-foreground">{item.detail}</p>
              </div>
            ))}
            {isOwner && visibilityNote ? (
              <p className="border-t border-border pt-4 text-muted-foreground">Visible to {visibilityNote}.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
      {homework && <HomeworkFeed feed={homework} />}
      {agentLogs && <AgentLogs logs={agentLogs} />}
      {partnerNotice && <PartnerNotice since={partnerNotice.since} />}
      {helpUse && <HelpUseSection use={helpUse} now={new Date()} />}
    </div>
  );
}
