import Link from "next/link";
import { Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { ProfileCard, type ProfileCardData } from "@/components/ctp/profile-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { directoryHref, type DirectoryParams } from "@/lib/profiles/directory-params";
import { ROLES, ROLE_LABELS } from "@/lib/roles";

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50";

export type DirectoryViewProps = {
  params: DirectoryParams;
  cohorts: { name: string; slug: string }[];
  result: { rows: ProfileCardData[]; total: number; page: number };
  pageCount: number;
  from: number;
  to: number;
  filtered: boolean;
};

/** For a fellow who was dropped. */
export const DirectoryClosed = () => (
  <div className="flex flex-col gap-8">
    <PageHeader title="Directory" />
    <EmptyState
      icon={<Users aria-hidden="true" />}
      title="The directory isn't open to you right now"
      body="It's for people who are in CTP now, and you're not in a cohort."
      action={
        <Button asChild variant="outline">
          <Link href="/me">Go to your dashboard</Link>
        </Button>
      }
    />
  </div>
);

// The directory's content: filters, results and pagination. The page computes the
// numbers from the database; this component only lays them out (also used in Storybook).
export function DirectoryView({ params, cohorts, result, pageCount, from, to, filtered }: DirectoryViewProps) {
  return (
  <div className="flex flex-col gap-8">
    <PageHeader title="Directory" description="Fellows, mentors, alumni, staff and partners who share their profile with platform members." />

    <form method="get" action="/directory" className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end" role="search">
      <div className="flex flex-col gap-2">
        <label htmlFor="directory-q" className="text-sm font-medium">Search by name</label>
        <Input id="directory-q" name="q" type="search" defaultValue={params.q} placeholder="Name" maxLength={80} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="directory-role" className="text-sm font-medium">Role</label>
        <select id="directory-role" name="role" defaultValue={params.role ?? ""} className={selectClass}>
          <option value="">All roles</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="directory-cohort" className="text-sm font-medium">Cohort</label>
        <select id="directory-cohort" name="cohort" defaultValue={params.cohort ?? ""} className={selectClass}>
          <option value="">All cohorts</option>
          {cohorts.map((cohort) => (
            <option key={cohort.slug} value={cohort.slug}>
              {cohort.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Apply</Button>
        {filtered ? (
          <Button asChild variant="ghost">
            <Link href="/directory">Clear</Link>
          </Button>
        ) : null}
      </div>
    </form>

    {result.rows.length === 0 ? (
      <EmptyState
        icon={<Users aria-hidden="true" />}
        title={filtered ? "No one matches these filters" : "No profiles to show yet"}
        body={filtered ? "Try a shorter name or clear the filters." : "Profiles appear here once their owners have signed in and chosen what to share."}
        action={
          filtered ? (
            <Button asChild variant="outline">
              <Link href="/directory">Show everyone</Link>
            </Button>
          ) : undefined
        }
      />
    ) : (
      <>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Showing {from} to {to} of {result.total} {result.total === 1 ? "person" : "people"}
        </p>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="People">
          {result.rows.map((profile) => (
            <li key={profile.publicId}>
              <ProfileCard profile={profile} />
            </li>
          ))}
        </ul>
        {pageCount > 1 ? (
          <nav aria-label="Pagination" className="flex items-center justify-between gap-4">
            {result.page > 1 ? (
              <Button asChild variant="outline">
                <Link href={directoryHref(params, result.page - 1)} rel="prev">Previous</Link>
              </Button>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted-foreground">
              Page {result.page} of {pageCount}
            </span>
            {result.page < pageCount ? (
              <Button asChild variant="outline">
                <Link href={directoryHref(params, result.page + 1)} rel="next">Next</Link>
              </Button>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </>
    )}
  </div>

  );
}
