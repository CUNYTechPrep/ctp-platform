import type { ReactNode } from "react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { FellowBadges } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { ClaimList, ClaimToRead } from "@/components/homework/entry-box";
import { FilterLinks } from "@/components/homework/filter-links";
import { KudosToRead } from "@/components/homework/kudos-box";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { Button } from "@/components/ui/button";
import { badgesForStaff, LEVELS } from "@/lib/badges/badges";
import { badgesHref, fellowHref, type BadgeFilters, type BadgesPath, type EntryOrder } from "@/lib/badges/filters";
import type { FellowToRead } from "@/lib/badges/service";
import { entriesInWords } from "@/lib/badges/standing";
import { DIMENSIONS } from "@/lib/homework/entry";
import { TRACK_LABELS } from "@/lib/permissions";
import { NO_NAME } from "@/lib/profiles/name";

import { ChangeBadges } from "./change-badges";

/** One week of something, with the week in front. */
function Weeks({ rows }: { rows: { id: string; week: number; children: ReactNode }[] }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {rows.map(({ id, week, children }) => (
        <li key={id} className="grid gap-1 p-4 sm:grid-cols-[5rem_1fr] sm:gap-4">
          <p className="text-sm text-muted-foreground">Week {week}</p>
          <div className="min-w-0">{children}</div>
        </li>
      ))}
    </ul>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3">
      <h3 className="font-heading text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Everything a fellow said for themselves, next to their level, for whoever decides about it. It shows what they wrote, and scores nothing. */
export function FellowView({ fellow, filters, by, path = "/admin/badges" }: { fellow: FellowToRead; filters: BadgeFilters; by: EntryOrder; path?: BadgesPath }) {
  const name = fellow.name.trim() || fellow.githubLogin || NO_NAME;
  const isFellow = fellow.roles.includes("FELLOW");
  const up = LEVELS.find((level) => level === fellow.badges.level + 1);
  const about = [fellow.entries?.section, fellow.githubLogin, ...fellow.tracks.map((track) => TRACK_LABELS[track]), ...fellow.cohorts].filter(Boolean);
  const settled = fellow.weeks.filter(({ progress }) => progress !== "not-started" && progress !== "started");
  const written = fellow.semesters.filter(({ entries, thanks }) => entries.length + thanks.length > 0);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={name}
        description={about.join(" · ")}
        actions={
          <Button asChild variant="outline">
            <Link href={badgesHref(filters, 1, path)}>Back to badges</Link>
          </Button>
        }
      />

      <section aria-labelledby="level" className="grid gap-4 rounded-lg border border-border bg-card p-4">
        <h2 id="level" className="font-heading text-xl font-semibold">
          Level and badges
        </h2>
        <FellowBadges badges={badgesForStaff(fellow.badges)} />
        <div className="flex flex-wrap items-center gap-2">
          {isFellow && up && <ChangeBadges userId={fellow.id} name={name} badges={fellow.badges} isFellow moveTo={up} />}
          <ChangeBadges userId={fellow.id} name={name} badges={fellow.badges} isFellow={isFellow} />
        </div>
      </section>

      {fellow.entries && (
        <section aria-labelledby="weeks" className="grid gap-3">
          <h2 id="weeks" className="font-heading text-xl font-semibold">
            This semester
          </h2>
          <p>{entriesInWords(fellow.entries)}.</p>
          {settled.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {settled.map(({ week, progress }, index) => (
                <li key={index} className="flex items-center gap-2 text-sm">
                  Week {week}
                  <ProgressBadge progress={progress} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {written.length === 0 ? (
        <EmptyState title="No entries yet" body="What they turn in as self-advocacy is here, together with what other fellows say they helped with." />
      ) : (
        <FilterLinks label="Entries" options={[{ href: fellowHref(fellow.id, filters, "part", path), text: "By part", current: by === "part" }, { href: fellowHref(fellow.id, filters, "week", path), text: "By week", current: by === "week" }]} />
      )}
      {written.map(({ semesterId, name: semester, track, entries, thanks }) => (
        <section key={`${semesterId} ${track}`} aria-label={`Self-advocacy, ${semester}`} className="grid gap-6">
          <h2 className="font-heading text-xl font-semibold">
            Self-advocacy, {semester}
            {fellow.semesters.filter((one) => one.semesterId === semesterId).length > 1 && ` (${track})`}
          </h2>
          {entries.length > 0 && by === "week" && <Weeks rows={entries.map(({ submissionId, week, claims }) => ({ id: submissionId, week, children: <ClaimList claims={claims} /> }))} />}
          {entries.length > 0 && by === "part" && (
            <>
              {DIMENSIONS.map(({ id, name: part }) => (
                <Part key={id} title={part}>
                  <Weeks rows={entries.map(({ submissionId, week, claims }) => ({ id: submissionId, week, children: <ClaimToRead claims={claims} dimension={id} /> }))} />
                </Part>
              ))}
              <Part title="Who helped them">
                <Weeks rows={entries.map(({ submissionId, week, claims }) => ({ id: submissionId, week, children: <KudosToRead kudos={claims.kudos} /> }))} />
              </Part>
            </>
          )}
          {thanks.length > 0 && (
            <Part title="Who they helped">
              <p className="text-sm text-muted-foreground">From the entries of other fellows who wrote their name. A nickname isn&apos;t found.</p>
              <Weeks rows={thanks.map(({ submissionId, from, week, text }, index) => ({ id: `${submissionId} ${index}`, week, children: <p className="break-words"><span className="font-medium">{from}:</span> {text}</p> }))} />
            </Part>
          )}
        </section>
      ))}

      {(fellow.previous || fellow.next) && (
        <nav aria-label="Other fellows" className="flex flex-wrap items-center justify-between gap-3">
          {fellow.previous ? (
            <Button asChild variant="outline">
              <Link href={fellowHref(fellow.previous.id, filters, by, path)} rel="prev">
                Previous: {fellow.previous.name}
              </Link>
            </Button>
          ) : (
            <span />
          )}
          {fellow.next && (
            <Button asChild variant="outline">
              <Link href={fellowHref(fellow.next.id, filters, by, path)} rel="next">
                Next: {fellow.next.name}
              </Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
