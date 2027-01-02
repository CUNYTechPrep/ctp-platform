import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { BackendNotice } from "@/components/ctp/partner-notice";
import type { BackendNotices } from "@/lib/ai/partner-account";
import type { ClassDay } from "@/lib/class-day/service";
import type { OwnClass } from "@/lib/class-docs/own-classes";
import type { OwnPages, PageLink } from "@/lib/dashboard/own-pages";
import type { HomeworkWeek } from "@/lib/homework/fellow";
import type { OwnTeam } from "@/lib/teams/service";

import { ClassDayCards } from "./class-day";
import { OwnClasses } from "./own-class";
import { OwnTeams } from "./own-teams";
import { ThisWeek } from "./this-week";

export type OverviewProps = {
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
  /** What the classes are about that they're a fellow in. */
  ownClasses?: OwnClass[];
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
        {links.map(({ href, text, about }) => (
          // Two claims of one entry lead to the same page.
          <li key={`${href} ${text}`} className="relative p-4 hover:bg-muted/60">
            <AppLink href={href} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
              {text}
            </AppLink>
            {about && <p className="text-sm text-muted-foreground">{about}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The first page of the dashboard, in the same order for everyone: what needs them, their class, their team, and their pages on a phone. */
export function Overview({ own: { notes, waiting }, classes = [], now, pages = [], partner = null, weeks = null, ownClasses = [], teams = [], hasTeamPage = false, backendNotices }: OverviewProps) {
  const [current, before] = [teams.filter(({ past }) => !past), teams.filter(({ past }) => past)];
  return (
    <>
      {notes.map((note) => <p key={note}>{note}</p>)}
      {classes.length > 0 && now && <ClassDayCards classes={classes} now={now} />}
      {weeks && <ThisWeek weeks={weeks} />}
      {waiting.length > 0 && <Pages id="waiting" title="Waiting for you" links={waiting} />}
      <OwnClasses classes={ownClasses} />
      {partner}
      {current.length > 0 && <OwnTeams teams={current} hasPage={hasTeamPage} />}
      {before.length > 0 && <OwnTeams teams={before} past />}
      {pages.length > 0 && <div className="lg:hidden"><Pages id="your-pages" title="Your pages" links={pages} /></div>}
      {backendNotices && <BackendNotice notices={backendNotices} brief />}
    </>
  );
}
