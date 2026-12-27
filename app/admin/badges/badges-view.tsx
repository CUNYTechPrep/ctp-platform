import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { FellowBadges } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { badgesForStaff } from "@/lib/badges/badges";
import type { listBadgeHolders } from "@/lib/badges/service";
import { NO_NAME } from "@/lib/profiles/name";
import { TRACK_LABELS } from "@/lib/permissions";
import { rolesInWords } from "@/lib/roles";

import { ChangeBadges } from "./change-badges";

export type BadgeList = Awaited<ReturnType<typeof listBadgeHolders>>;

/** Staff have it under Admin, and instructors under what they teach. */
export type BadgesPath = "/admin/badges" | "/teaching/badges";

export function badgesHref(q: string, page: number, path: BadgesPath = "/admin/badges"): string {
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}) });
  return params.size > 0 ? `${path}?${params}` : path;
}

export function BadgesView({ list, q, pageCount, path = "/admin/badges" }: { path?: BadgesPath; list: BadgeList; q: string; pageCount: number }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Badges"
        description="Give a fellow a badge, or take one away. Every fellow starts at FE1. The fellow decides which ones their profile shows."
        actions={
          <Button asChild variant="outline">
            {path === "/admin/badges" ? <Link href="/admin">Back to admin</Link> : <Link href="/me">Back to your dashboard</Link>}
          </Button>
        }
      />
      <form method="get" action={path} role="search" className="flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-col gap-2 sm:w-80">
          <Label htmlFor="badges-q">Name or GitHub login</Label>
          <Input id="badges-q" name="q" type="search" defaultValue={q} maxLength={80} />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {list.rows.length === 0 ? (
        <EmptyState title={q ? "Nobody by that name" : "No fellows yet"} body={q ? "Try a part of the name, or their GitHub login." : "Fellows are here once they have signed in."} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Badges</TableHead>
                <TableHead>
                  <span className="sr-only">Change</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((person) => {
                const name = person.name.trim() || person.githubLogin || NO_NAME;
                const about = [person.roles.includes("FELLOW") ? null : rolesInWords(person.roles), person.githubLogin, ...person.tracks.map((track) => TRACK_LABELS[track]), ...person.cohorts].filter(Boolean);
                return (
                  <TableRow key={person.id}>
                    <TableCell>
                      <p className="font-medium">{name}</p>
                      <p className="text-muted-foreground">{about.join(" · ")}</p>
                    </TableCell>
                    <TableCell><FellowBadges badges={badgesForStaff(person.badges)} size="small" /></TableCell>
                    <TableCell className="text-right">
                      {person.mine && <ChangeBadges userId={person.id} name={name} badges={person.badges} isFellow={person.roles.includes("FELLOW")} />}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={badgesHref(q, list.page - 1, path)} rel="prev">
                Previous
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            Page {list.page} of {pageCount}
          </span>
          {list.page < pageCount ? (
            <Button asChild variant="outline">
              <Link href={badgesHref(q, list.page + 1, path)} rel="next">
                Next
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
