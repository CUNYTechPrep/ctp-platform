import Link from "next/link";

import { FellowBadges } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BadgeToSee } from "@/lib/badges/badges";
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
  /** Only the ones the owner shows. */
  badges: BadgeToSee[];
  /** Owner only: a short description of who can see the profile. */
  visibilityNote: string | null;
  /** The link to a fellow's private page, only for the people who look after them. */
  privatePage: { href: string; text: string } | null;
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
  privatePage,
}: PublicProfileViewProps) {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <PageHeader
          title={name}
          description={headline ?? undefined}
          actions={
            isOwner ? (
              <>
                <Button asChild variant="outline">
                  <Link href="/me">Your dashboard</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/me/profile">Edit your profile</Link>
                </Button>
              </>
            ) : privatePage ? (
              <Button asChild variant="outline">
                <Link href={privatePage.href}>{privatePage.text}</Link>
              </Button>
            ) : undefined
          }
        />
        {isOwner && visibilityNote ? <WhoSeesIt open>This is your profile, the way others see it. Visible to {visibilityNote}.</WhoSeesIt> : null}
      </div>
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
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
