import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireUser, withViewer, viewerOf } from "@/lib/auth/session";
import { DIRECTORY_PAGE_SIZE, listDirectory } from "@/lib/profiles/service";
import { directoryHref, parseDirectoryParams } from "@/lib/profiles/directory-params";

import { DirectoryClosed, DirectoryView } from "./directory-view";

export const metadata: Metadata = {
  title: "Directory | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

// Everyone who's signed in, except a fellow who was dropped. Lists the profiles this viewer may see, with
// search by name and filters by role and cohort. The filters are a plain GET
// form, so the page works without JavaScript.
export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireUser("/directory");
  if (user.dropped) return <DirectoryClosed />;
  const params = parseDirectoryParams(await searchParams);

  const data = await withViewer(async (session, db) => {
    const [result, cohorts] = await Promise.all([
      listDirectory(db, viewerOf(session), { q: params.q, role: params.role, cohort: params.cohort, page: params.page }),
      db.cohort.findMany({ orderBy: [{ startsOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { name: true, slug: true } }),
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
    <DirectoryView
      params={params}
      cohorts={cohorts}
      result={result}
      pageCount={pageCount}
      from={from}
      to={to}
      filtered={filtered}
    />
  );
}
