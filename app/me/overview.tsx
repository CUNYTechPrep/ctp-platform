import Link from "next/link";

import { PartnerNotice, StaffNotice } from "@/components/ctp/partner-notice";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { RoleCard } from "@/lib/dashboard/role-cards";
import type { Role } from "@/lib/roles";
import type { OwnTeam } from "@/lib/teams/service";

import { OwnTeams } from "./own-teams";

export type OverviewProps = {
  name: string;
  email: string;
  avatarSrc: string | null;
  roles: readonly Role[];
  /** How they sign in, in words. Null for an account that can't. */
  signIn: string | null;
  cards: RoleCard[];
  /** The teams they're on. */
  teams?: OwnTeam[];
  /** An EPL partner owns the backend their key uses. It's on the page for their AI help too. */
  partnerNotice?: { since: string | null; named: boolean } | null;
  /** Someone on staff owns the backend of one of their keys. */
  staffBackend?: boolean;
};

/** The first page of the dashboard: their account, a card for each role and their teams. */
export function Overview({ name, email, avatarSrc, roles, signIn, cards, teams = [], partnerNotice, staffBackend = false }: OverviewProps) {
  return (
    <>
      <div className="grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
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
      {partnerNotice && <PartnerNotice {...partnerNotice} />}
      {staffBackend && <StaffNotice />}
      {teams.length > 0 && <OwnTeams teams={teams} />}
    </>
  );
}
