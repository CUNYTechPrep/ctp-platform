import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { FellowBadges } from "@/components/ctp/fellow-badges";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { badgesForStaff } from "@/lib/badges/badges";
import { badgesHref, fellowHref, NO_FILTERS, type BadgeFilters, type BadgesPath } from "@/lib/badges/filters";
import { entriesInWords } from "@/lib/badges/standing";
import type { listBadgeHolders } from "@/lib/badges/service";
import { NO_NAME } from "@/lib/profiles/name";
import { TRACK_LABELS } from "@/lib/permissions";
import { rolesInWords } from "@/lib/roles";

import { ChangeBadges } from "./change-badges";

export type BadgeList = Awaited<ReturnType<typeof listBadgeHolders>>;

export function BadgesView({ list, filters, pageCount, path = "/admin/badges" }: { path?: BadgesPath; list: BadgeList; filters: BadgeFilters; pageCount: number }) {
  const { q, section, missing } = filters;
  const to = (change: Partial<BadgeFilters>) => badgesHref({ ...filters, ...change }, 1, path);
  const isFiltered = q !== "" || section !== "" || missing;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Badges"
        description="Open a fellow to read their self-advocacy and move their level. Every fellow starts at FE1, and decides which badges their profile shows."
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
        {section && <input type="hidden" name="section" value={section} />}
        {missing && <input type="hidden" name="missing" value="1" />}
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {(list.sections.length > 0 || section || missing) && (
        <div className="flex flex-col gap-3">
          {(list.sections.length > 1 || section) && <FilterLinks label="Class" options={[{ href: to({ section: "" }), text: "All", current: section === "" }, ...list.sections.map(({ id, name }) => ({ href: to({ section: id }), text: name, current: id === section }))]} />}
          <FilterLinks label="Weekly entries" options={[{ href: to({ missing: false }), text: "Everyone", current: !missing }, { href: to({ missing: true }), text: "Missing an entry", current: missing }]} />
        </div>
      )}
      {list.rows.length === 0 ? (
        <EmptyState
          title={q ? "Nobody by that name" : missing ? "Nobody is missing an entry" : isFiltered ? "Nobody here" : "No fellows yet"}
          body={q ? "Try a part of the name, or their GitHub login. The other filters count too." : missing ? "Every entry that's due is turned in or excused." : isFiltered ? "Pick another class, or see all of them." : "Fellows are here once they have signed in."}
          action={isFiltered ? <Button asChild variant="outline"><Link href={badgesHref(NO_FILTERS, 1, path)}>Show everyone</Link></Button> : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Badges</TableHead>
                <TableHead>Weekly entries</TableHead>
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
                      {person.mine ? (
                        <Link href={fellowHref(person.id, filters, "week", path)} className="font-medium text-link underline underline-offset-4">
                          {name}
                        </Link>
                      ) : (
                        <p className="font-medium">{name}</p>
                      )}
                      <p className="text-muted-foreground">{about.join(" · ")}</p>
                    </TableCell>
                    <TableCell><FellowBadges badges={badgesForStaff(person.badges)} size="small" /></TableCell>
                    <TableCell>
                      {person.entries && (
                        <>
                          <p>{entriesInWords(person.entries)}</p>
                          <p className="text-muted-foreground">
                            {person.entries.section}
                            {person.entries.last !== null && ` · Last one: week ${person.entries.last}`}
                          </p>
                        </>
                      )}
                    </TableCell>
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
              <Link href={badgesHref(filters, list.page - 1, path)} rel="prev">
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
              <Link href={badgesHref(filters, list.page + 1, path)} rel="next">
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
