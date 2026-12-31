import Link from "next/link";
import { ArrowLeft, ArrowRight, Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { ProfileCard, type ProfileCardData } from "@/components/ctp/profile-card";
import { TopBar } from "@/components/ctp/top-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { directoryHref, type DirectoryParams } from "@/lib/profiles/directory-params";
import { ROLES, ROLE_LABELS } from "@/lib/roles";

const selectClass =
  "h-12 w-full min-w-0 rounded-full border border-input bg-background px-4 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-auto md:max-w-56";

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

export type DirectoryViewProps = {
  params: DirectoryParams;
  cohorts: { name: string; slug: string }[];
  result: { rows: ProfileCardData[]; total: number; /** How many this viewer can see before the filters. */ everyone: number; page: number };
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

// The directory's content: the search in the bar, the people and the pages. The page computes the
// numbers from the database; this component only lays them out (also used in Storybook).
export function DirectoryView({ params, cohorts, result, pageCount, from, to, filtered }: DirectoryViewProps) {
  return (
    <div>
      <TopBar
        name="Directory"
        facts={result.everyone > 0 && <span>{people(result.everyone)} you can see</span>}
        title="Who are you looking for?"
        note="Fellows, mentors, alumni, staff and partners who share their profile with platform members."
      >
        {/* The key makes it start over when Clear or Back changes the filters, because a box keeps what it had otherwise. */}
        <form key={directoryHref(params, 1)} method="get" action="/directory" role="search" className="grid grid-cols-2 gap-2.5 py-1 md:flex md:items-center">
          <label htmlFor="directory-q" className="sr-only">Search by name</label>
          <Input id="directory-q" name="q" type="search" defaultValue={params.q} placeholder="Search by name" maxLength={80} className="col-span-2 h-12 px-4 md:min-w-0 md:flex-1 md:text-base" />
          <label htmlFor="directory-role" className="sr-only">Role</label>
          <select id="directory-role" name="role" defaultValue={params.role ?? ""} className={selectClass}>
            <option value="">All roles</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <label htmlFor="directory-cohort" className="sr-only">Cohort</label>
          <select id="directory-cohort" name="cohort" defaultValue={params.cohort ?? ""} className={selectClass}>
            <option value="">All cohorts</option>
            {cohorts.map((cohort) => (
              <option key={cohort.slug} value={cohort.slug}>
                {cohort.name}
              </option>
            ))}
          </select>
          <div className="col-span-2 flex gap-2.5">
            <Button type="submit" size="lg" className="max-md:flex-1">Search</Button>
            {filtered ? (
              <Button asChild variant="ghost" size="lg">
                <Link href="/directory">Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>
      </TopBar>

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
        <div className="grid gap-4.5">
          {/* The number in the bar is from before the filters, so with a filter this says how many fit. */}
          {filtered && <p className="text-muted-foreground">{people(result.total)} found</p>}
          <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3" aria-label="People">
            {result.rows.map((profile) => (
              <li key={profile.publicId} className="min-w-0">
                <ProfileCard profile={profile} />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-muted-foreground">
            <p aria-live="polite">
              {from} to {to} of {people(result.total)}
            </p>
            {pageCount > 1 ? (
              <nav aria-label="Pagination" className="flex flex-wrap items-center gap-3.5">
                {result.page > 1 ? (
                  <Button asChild variant="outline" className="text-foreground">
                    <Link href={directoryHref(params, result.page - 1)} rel="prev"><ArrowLeft aria-hidden="true" /> Previous page</Link>
                  </Button>
                ) : null}
                <span>
                  Page {result.page} of {pageCount}
                </span>
                {result.page < pageCount ? (
                  <Button asChild variant="outline" className="text-foreground">
                    <Link href={directoryHref(params, result.page + 1)} rel="next">Next page <ArrowRight aria-hidden="true" /></Link>
                  </Button>
                ) : null}
              </nav>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
