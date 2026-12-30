import Link from "next/link";
import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { BackendNotice } from "@/components/ctp/partner-notice";
import { RoleBadges } from "@/components/ctp/role-badge";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import type { BackendNotices } from "@/lib/ai/partner-account";
import type { ClassDay } from "@/lib/class-day/service";
import type { OwnPages, PageLink } from "@/lib/dashboard/own-pages";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import type { Role } from "@/lib/roles";
import type { OwnTeam } from "@/lib/teams/service";

import { ClassDayCards } from "./class-day";
import { OwnTeams } from "./own-teams";
import { ThisWeek } from "./this-week";

export type OverviewProps = {
  publicId: string;
  name: string;
  email: string;
  avatarSrc: string | null;
  roles: readonly Role[];
  /** How they sign in, in words. Null for an account that can't. */
  signIn: string | null;
  /** For whoever signs in with GitHub and could use email links too: whether their authenticator app is connected. */
  app?: "connected" | "none";
  own: OwnPages;
  /** The classes of today that they teach. */
  classes?: ClassDay[];
  now?: Date;
  /** All of their pages. A phone has the menu behind a button, so they're here too. */
  pages?: PageLink[];
  /** What an EPL partner has: their account, their keys and their teams. */
  partner?: ReactNode;
  /** A fellow's homework. Null for everyone else. */
  weeks?: HomeworkWeek[] | null;
  /** The teams they're on. */
  teams?: OwnTeam[];
  /** They have the page about their team. */
  hasTeamPage?: boolean;
  /** Who else than CTP owns a backend that their keys use. All of it is on the page for their AI help. */
  backendNotices?: BackendNotices;
};

/** Pages they can go to, a whole row for each. */
function Pages({ id, title, links }: { id: string; title: string; links: PageLink[] }) {
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="font-heading text-xl font-semibold">
        {title}
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        {links.map(({ href, text }) => (
          <li key={href} className="relative p-4 hover:bg-muted/60">
            <AppLink href={href} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
              {text}
            </AppLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The first page of the dashboard, in the same order for everyone: what needs them, their pages, their team, and their account last. */
export function Overview({ publicId, name, email, avatarSrc, roles, signIn, app, own: { notes, waiting }, classes = [], now, pages = [], partner = null, weeks = null, teams = [], hasTeamPage = false, backendNotices }: OverviewProps) {
  const [current, before] = [teams.filter(({ past }) => !past), teams.filter(({ past }) => past)];
  return (
    <>
      {notes.map((note) => <p key={note}>{note}</p>)}
      {classes.length > 0 && now && <ClassDayCards classes={classes} now={now} />}
      {weeks && <ThisWeek weeks={weeks} />}
      {waiting.length > 0 && <Pages id="waiting" title="Waiting for you" links={waiting} />}
      {partner}
      {current.length > 0 && <OwnTeams teams={current} hasPage={hasTeamPage} />}
      {before.length > 0 && <OwnTeams teams={before} past />}
      {pages.length > 0 && <div className="lg:hidden"><Pages id="your-pages" title="Your pages" links={pages} /></div>}
      {backendNotices && <BackendNotice notices={backendNotices} brief />}
      <section aria-labelledby="your-account" className="grid gap-4">
        <h2 id="your-account" className="font-heading text-xl font-semibold">
          Your account
        </h2>
        <div className="flex items-center gap-4">
          <UserAvatar name={name} image={avatarSrc} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium break-words">{name}</p>
            {name !== email && <p className="text-sm break-all text-muted-foreground">{email}</p>}
            <RoleBadges roles={roles} />
          </div>
        </div>
        {signIn && <p className="text-sm text-muted-foreground">{signIn}</p>}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/people/${publicId}`}>See your profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/me/profile">Edit your profile</Link>
          </Button>
          {app && (
            <Button asChild variant="outline">
              <Link href="/me/authenticator">{app === "connected" ? "Your authenticator app" : "Set up an authenticator app"}</Link>
            </Button>
          )}
        </div>
        <WhoSeesIt quiet>Only you can open this page.</WhoSeesIt>
      </section>
    </>
  );
}
