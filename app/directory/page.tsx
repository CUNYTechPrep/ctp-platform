import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { ProfileCard } from "@/components/ctp/profile-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePlatformUser, withViewer, viewerOf } from "@/lib/auth/session";
import { DIRECTORY_PAGE_SIZE, listDirectory } from "@/lib/profiles/service";
import { directoryHref, parseDirectoryParams } from "@/lib/profiles/directory-params";
import { ROLE_LABELS, ROLES } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Directory | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50";

// Platform members (not guests). Lists the profiles this viewer may see, with
// search by name and filters by role and cohort. The filters are a plain GET
// form, so the page works without JavaScript.
export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformUser("/directory");
  const params = parseDirectoryParams(await searchParams);

  const data = await withViewer(async (session, db) => {
    const [result, cohorts] = await Promise.all([
      listDirectory(db, viewerOf(session), { q: params.q, role: params.role, cohort: params.cohort, page: params.page }),
      db.cohort.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { name: true, slug: true } }),
    ]);
    return { result, cohorts };
  });
  const { result, cohorts } = data;
  const pageCount = Math.max(1, Math.ceil(result.total / DIRECTORY_PAGE_SIZE));
  // Past the last page (for example after a profile was hidden): go to the last page that has rows.
  if (result.total > 0 && result.rows.length === 0) redirect(directoryHref(params, pageCount));
  const from = result.total === 0 ? 0 : (result.page - 1) * DIRECTORY_PAGE_SIZE + 1;
  const to = Math.min(result.total, result.page * DIRECTORY_PAGE_SIZE);
  const filtered = Boolean(params.q || params.role || params.cohort);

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
              <li key={profile.slug}>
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
