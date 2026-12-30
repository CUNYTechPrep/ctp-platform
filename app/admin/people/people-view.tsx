import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadges } from "@/components/ctp/role-badge";
import { FilterLinks } from "@/components/homework/filter-links";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { canBatch, type BatchChoices } from "@/lib/admin/batch-words";
import type { listPeople } from "@/lib/admin/people";
import { isFiltered, peopleHref, type PeopleFilters } from "@/lib/admin/people-filters";
import type { FilterChoices } from "@/lib/admin/people-search";
import { canAny, removeRefusal, rolesToGive, TRACK_MANAGERS } from "@/lib/admin/scope";
import { accessInWords } from "@/lib/admin/staff-access";
import { teachingInWords } from "@/lib/admin/teaching-change";
import { can, type Permission, type Who } from "@/lib/permissions";

import { ChangeRoles } from "./change-roles";
import { PeopleSearch } from "./people-search-form";
import { PickOne, PickPeople } from "./pick-people";
import { RemoveAccount } from "./remove-account";
import { ResetAuthenticator } from "./reset-authenticator";
import { StaffAccessButton } from "./staff-access";
import { TeachingButton } from "./teaching";

const STATUS = { ACTIVE: "Active", SUSPENDED: "Suspended", CLOSED: "Closed" } as const;

export type PeopleList = Awaited<ReturnType<typeof listPeople>>;

const TRACK_STAFF_PERMISSIONS: readonly Permission[] = ["staff.manage", "web_dev.staff", "data_science.staff"];

/** Every open account that fits the filters, with buttons to change one or several at once, or every closed one. `myId` is the staff member who's looking. */
export function PeopleView({ list, filters, choices = {}, batch = null, closed = false, pageCount, myId, actor }: { list: PeopleList; filters: PeopleFilters; /** What each filter can be. Only the ones they get. */ choices?: FilterChoices; /** What they can change for several people at once. */ batch?: BatchChoices | null; closed?: boolean; pageCount: number; myId: string; /** What the one who looks may do. */ actor: Who }) {
  const { q } = filters;
  const picks = batch !== null && canBatch(batch) && list.rows.length > 0;
  const gives = rolesToGive(actor);
  // Everyone on staff can step back from something of their own.
  const managesStaff = TRACK_STAFF_PERMISSIONS.some((permission) => can(actor, permission));
  const managesTracks = canAny(actor, TRACK_MANAGERS);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="People"
        description={`${list.total} ${closed ? "closed " : ""}${list.total === 1 ? "account" : "accounts"}${q ? ` for “${q}”` : ""}${isFiltered(filters) ? " with these filters" : ""}, newest first.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      <FilterLinks label="Accounts" options={[{ href: peopleHref({ q }), text: "Open", current: !closed }, { href: peopleHref({ q }, 1, true), text: "Closed", current: closed }]} />
      <PeopleSearch filters={filters} choices={choices} closed={closed} />
      {list.rows.length === 0 ? (
        <EmptyState title="Nobody found" body={closed ? "Accounts that staff removed are here." : `${isFiltered(filters) ? "Try fewer filters" : "Try a part of the name or the email"}. People are here once they have signed in, and removed accounts are under Closed.`} />
      ) : (
        <PickPeople key={peopleHref(filters, list.page)} batch={picks ? batch : null} ids={list.rows.map(({ id }) => id)} total={list.total} filters={filters}>
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                {picks && (
                  <TableHead className="w-8">
                    <span className="sr-only">Pick</span>
                  </TableHead>
                )}
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>
                  <span className="sr-only">Change or remove</span>
                </TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Cohorts</TableHead>
                <TableHead>Profile</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((person) => (
                <TableRow key={person.id}>
                  {picks && (
                    <TableCell>
                      <PickOne id={person.id} name={person.name.trim() || person.email} />
                    </TableCell>
                  )}
                  <TableCell className="font-medium">{person.name || "No name"}</TableCell>
                  <TableCell className="max-w-56 truncate">{person.email}</TableCell>
                  <TableCell>
                    <RoleBadges roles={person.roles} />
                    {person.roles.includes("STAFF") && <p className="mt-1 text-sm text-muted-foreground">{accessInWords(person)}</p>}
                    {teachingInWords(person.teaching) && <p className="mt-1 text-sm text-muted-foreground">{teachingInWords(person.teaching)}</p>}
                  </TableCell>
                  <TableCell>
                    {!closed && (
                      <div className="flex gap-1">
                        {gives.length > 0 && (!person.adminsOnly || can(actor, "staff.manage")) && <ChangeRoles gives={gives} person={{ id: person.id, name: person.name.trim() || person.email, email: person.email, roles: person.roles }} isSelf={person.id === myId} />}
                        {person.roles.includes("STAFF") && (managesStaff || person.id === myId) && <StaffAccessButton person={{ id: person.id, name: person.name.trim() || person.email, staffRoles: person.staffRoles, extraPermissions: person.extraPermissions }} actor={actor} isSelf={person.id === myId} />}
                        {person.roles.length > 0 && (managesTracks || (person.id === myId && teachingInWords(person.teaching) !== "")) && <TeachingButton person={{ id: person.id, name: person.name.trim() || person.email, email: person.email, roles: person.roles, teaching: person.teaching }} actor={actor} isSelf={person.id === myId} />}
                        {person.authenticator && can(actor, "staff.manage") && person.id !== myId && <ResetAuthenticator person={{ id: person.id, name: person.name.trim() || person.email }} />}
                        {removeRefusal(actor, { roles: person.roles, guarded: person.adminsOnly }) === null && person.id !== myId && <RemoveAccount person={{ id: person.id, name: person.name.trim() || person.email, email: person.email, roles: person.roles, keys: person.keys }} />}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={person.status === "SUSPENDED" ? "destructive" : "outline"}>{STATUS[person.status]}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{person.cohorts.join(", ") || "None"}</TableCell>
                  <TableCell>
                    {closed ? (
                      <Link href={`/admin/people/closed/${encodeURIComponent(person.id)}`} className="text-link underline-offset-4 hover:underline">
                        What&apos;s kept<span className="sr-only"> of {person.name.trim() || person.email}</span>
                      </Link>
                    ) : person.publicId ? (
                      <div className="flex flex-col gap-1">
                        <Link href={`/people/${person.publicId}`} className="text-link underline-offset-4 hover:underline">
                          View profile<span className="sr-only"> of {person.name.trim() || person.email}</span>
                        </Link>
                        {person.privatePage && (
                          <Link href={`/people/${person.publicId}/private`} className="text-link underline-offset-4 hover:underline">
                            {person.privatePage}<span className="sr-only"> of {person.name.trim() || person.email}</span>
                          </Link>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">None yet</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        </PickPeople>
      )}
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={peopleHref(filters, list.page - 1, closed)} rel="prev">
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
              <Link href={peopleHref(filters, list.page + 1, closed)} rel="next">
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
