import Link from "next/link";

import { BackendNotice } from "@/components/ctp/partner-notice";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { BackendNotices } from "@/lib/ai/partner-account";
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
  /** For whoever signs in with GitHub and could use email links too: whether their authenticator app is connected. */
  app?: "connected" | "none";
  cards: RoleCard[];
  /** The teams they're on. */
  teams?: OwnTeam[];
  /** Who else than CTP owns a backend that their keys use. It's on the page for their AI help too. */
  backendNotices?: BackendNotices;
};

/** The first page of the dashboard: their account, a card for each role and their teams. */
export function Overview({ name, email, avatarSrc, roles, signIn, app, cards, teams = [], backendNotices }: OverviewProps) {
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
          {app && (
            <CardFooter className="mt-auto">
              <Button asChild size="sm" variant="secondary">
                <Link href="/me/authenticator">{app === "connected" ? "Your authenticator app" : "Set up an authenticator app"}</Link>
              </Button>
            </CardFooter>
          )}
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
      {backendNotices && <BackendNotice notices={backendNotices} />}
      {teams.length > 0 && <OwnTeams teams={teams} />}
    </>
  );
}
