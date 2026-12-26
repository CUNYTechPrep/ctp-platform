import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadges } from "@/components/ctp/role-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { listPeople } from "@/lib/admin/people";

import { ChangeRoles } from "./change-roles";

export type PeopleList = Awaited<ReturnType<typeof listPeople>>;

export function peopleHref(q: string, page: number): string {
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}) });
  return params.size > 0 ? `/admin/people?${params}` : "/admin/people";
}

/** Every account, and a button to change its roles. `myId` is the staff member who's looking. */
export function PeopleView({ list, q, pageCount, myId }: { list: PeopleList; q: string; pageCount: number; myId: string }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="People"
        description={`${list.total} ${list.total === 1 ? "account" : "accounts"}${q ? ` for “${q}”` : ""}, newest first.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      <form method="get" action="/admin/people" role="search" className="flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-col gap-2 sm:w-80">
          <Label htmlFor="people-q">Name, email or GitHub login</Label>
          <Input id="people-q" name="q" type="search" defaultValue={q} maxLength={80} />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {list.rows.length === 0 ? (
        <EmptyState title="Nobody found" body="Try a part of the name or the email. People are here once they have signed in." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>
                  <span className="sr-only">Change</span>
                </TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Cohorts</TableHead>
                <TableHead>Profile</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((person) => (
                <TableRow key={person.id}>
                  <TableCell className="font-medium">{person.name || "No name"}</TableCell>
                  <TableCell className="max-w-56 truncate">{person.email}</TableCell>
                  <TableCell>
                    <RoleBadges roles={person.roles} />
                  </TableCell>
                  <TableCell>
                    <ChangeRoles person={{ id: person.id, name: person.name.trim() || person.email, email: person.email, roles: person.roles }} isSelf={person.id === myId} />
                  </TableCell>
                  <TableCell>
                    <Badge variant={person.status === "ACTIVE" ? "outline" : "destructive"}>{person.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{person.cohorts.join(", ") || "None"}</TableCell>
                  <TableCell>
                    {person.profileSlug ? (
                      <Link href={`/people/${person.profileSlug}`} className="text-link underline-offset-4 hover:underline">
                        View profile
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">None yet</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={peopleHref(q, list.page - 1)} rel="prev">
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
              <Link href={peopleHref(q, list.page + 1)} rel="next">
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
