import Link from "next/link";

import { ChangeMenu } from "@/components/ctp/change-menu";
import { EmptyState } from "@/components/ctp/empty-state";
import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead, opensRow } from "@/components/ctp/list-table";
import { RoleBadges } from "@/components/ctp/role-badge";
import { FilterLinks } from "@/components/homework/filter-links";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { canBatch, type BatchChoices } from "@/lib/admin/batch-words";
import type { listPeople } from "@/lib/admin/people";
import { isFiltered, peopleHref, type PeopleFilters } from "@/lib/admin/people-filters";
import type { FilterChoices } from "@/lib/admin/people-search";
import { canAny, INVITE_PERMISSIONS, removeRefusal, rolesToGive, TRACK_MANAGERS } from "@/lib/admin/scope";
import { accessInWords } from "@/lib/admin/staff-access";
import { teachingInWords } from "@/lib/admin/teaching-change";
import type { InvitationView } from "@/lib/invitations/service";
import { can, type Permission, type Who } from "@/lib/permissions";

import { InvitationsTable } from "../invitations/invitations-table";
import { ChangeRoles } from "./change-roles";
import { InviteButton, PeopleFrame } from "./people-frame";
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
export function PeopleView({ list, filters, choices = {}, batch = null, invited = null, closed = false, pageCount, myId, actor }: { list: PeopleList; filters: PeopleFilters; /** What each filter can be. Only the ones they get. */ choices?: FilterChoices; /** What they can change for several people at once. */ batch?: BatchChoices | null; /** Open invitations that fit the search. Only for someone who may invite people. */ invited?: { total: number; rows: InvitationView[] } | null; closed?: boolean; pageCount: number; myId: string; /** What the one who looks may do. */ actor: Who }) {
  const { q } = filters;
  const picks = batch !== null && canBatch(batch) && list.rows.length > 0;
  const gives = rolesToGive(actor);
  // Everyone on staff can step back from something of their own.
  const managesStaff = TRACK_STAFF_PERMISSIONS.some((permission) => can(actor, permission));
  const managesTracks = canAny(actor, TRACK_MANAGERS);
  return (
    <PeopleFrame
      who={actor}
      current="/admin/people"
      title="People"
      description={`${list.total} ${closed ? "closed " : ""}${list.total === 1 ? "account" : "accounts"}${q ? ` for “${q}”` : ""}${isFiltered(filters) ? " with these filters" : ""}, newest first.`}
      actions={canAny(actor, INVITE_PERMISSIONS) && <InviteButton />}
    >
      <div className="flex flex-col gap-8">
      <FilterLinks label="Accounts" options={[{ href: peopleHref({ q }), text: "Open", current: !closed }, { href: peopleHref({ q }, 1, true), text: "Closed", current: closed }]} />
      <PeopleSearch filters={filters} choices={choices} closed={closed} />
      {invited && invited.total > 0 && (
        // Open for a search, because it can be who they're looking for.
        <details key={q} open={q !== ""} className="grid min-w-0 gap-4">
          <summary className="w-fit cursor-pointer font-medium">{invited.total} open {invited.total === 1 ? "invitation" : "invitations"}</summary>
          <div className="grid min-w-0 gap-3 pt-4">
            <InvitationsTable rows={invited.rows} actor={actor} />
            {invited.total > invited.rows.length && <p className="text-sm text-muted-foreground">These are the newest {invited.rows.length}. <Link href="/admin/invitations/sent?status=pending" className="text-link underline underline-offset-4">See all of them</Link>, or search for one.</p>}
          </div>
        </details>
      )}
      {list.rows.length === 0 ? (
        <EmptyState title={invited && invited.total > 0 ? "No account yet" : "Nobody found"} body={closed ? "Accounts that staff removed are here." : `${isFiltered(filters) ? "Try fewer filters" : "Try a part of the name or the email"}. People are here once they have signed in, and removed accounts are under Closed.`} />
      ) : (
        <PickPeople key={peopleHref(filters, list.page)} batch={picks ? batch : null} ids={list.rows.map(({ id }) => id)} total={list.total} filters={filters}>
        <div className="overflow-x-auto rounded-lg border border-border">
          <ListTable>
            <ListTableHeader>
              <ListTableRow>
                {picks && (
                  <ListTableHead className="w-8">
                    <span className="sr-only">Pick</span>
                  </ListTableHead>
                )}
                <ListTableHead>Name</ListTableHead>
                <ListTableHead>Roles</ListTableHead>
                <ListTableHead>Email</ListTableHead>
                <ListTableHead>Cohorts</ListTableHead>
                <ListTableHead>
                  <span className="sr-only">{closed ? "What's kept" : "Change"}</span>
                </ListTableHead>
              </ListTableRow>
            </ListTableHeader>
            <ListTableBody>
              {list.rows.map((person) => {
                const name = person.name.trim() || person.email;
                const isSelf = person.id === myId;
                return (
                  <ListTableRow key={person.id}>
                    {picks && (
                      <ListTableCell place="pick">
                        <PickOne id={person.id} name={name} />
                      </ListTableCell>
                    )}
                    <ListTableRowHead place="first">
                      <div className="flex flex-wrap items-center gap-2">
                        {!closed && person.publicId ? (
                          <Link href={`/people/${person.publicId}`} className={`text-link underline-offset-4 hover:underline ${opensRow}`}>
                            {name}
                          </Link>
                        ) : (
                          person.name || "No name"
                        )}
                        {person.status !== "ACTIVE" && <Badge variant={person.status === "SUSPENDED" ? "destructive" : "outline"}>{STATUS[person.status]}</Badge>}
                      </div>
                      {!closed && person.publicId && person.privatePage && (
                        <Link href={`/fellows/${person.publicId}`} className="relative z-10 font-normal text-link underline-offset-4 hover:underline">
                          {person.privatePage}<span className="sr-only"> of {name}</span>
                        </Link>
                      )}
                    </ListTableRowHead>
                    <ListTableCell place="first">
                      <RoleBadges roles={person.roles} />
                      {person.roles.includes("STAFF") && <p className="mt-1 text-sm text-muted-foreground">{accessInWords(person)}</p>}
                      {teachingInWords(person.teaching) && <p className="mt-1 text-sm text-muted-foreground">{teachingInWords(person.teaching)}</p>}
                    </ListTableCell>
                    <ListTableCell place="line" className="max-w-56 truncate">{person.email}</ListTableCell>
                    <ListTableCell place="more" className="text-muted-foreground">{person.cohorts.join(", ") || "No cohort"}</ListTableCell>
                    <ListTableCell place="end" className="text-right">
                      {closed ? (
                        <Link href={`/admin/people/closed/${encodeURIComponent(person.id)}`} className="text-link underline-offset-4 hover:underline">
                          What&apos;s kept<span className="sr-only"> of {name}</span>
                        </Link>
                      ) : (
                        <ChangeMenu
                          name={name}
                          items={[
                            gives.length > 0 && (!person.adminsOnly || can(actor, "staff.manage")) && { text: "Roles", window: <ChangeRoles gives={gives} person={{ id: person.id, name, email: person.email, roles: person.roles }} isSelf={isSelf} /> },
                            person.roles.includes("STAFF") && (managesStaff || isSelf) && { text: "Staff roles", window: <StaffAccessButton person={{ id: person.id, name, staffRoles: person.staffRoles, extraPermissions: person.extraPermissions }} actor={actor} isSelf={isSelf} /> },
                            person.roles.length > 0 && (managesTracks || (isSelf && teachingInWords(person.teaching) !== "")) && { text: "Teaching", window: <TeachingButton person={{ id: person.id, name, email: person.email, roles: person.roles, teaching: person.teaching }} actor={actor} isSelf={isSelf} /> },
                            person.authenticator && can(actor, "staff.manage") && !isSelf && { text: "Reset app", window: <ResetAuthenticator person={{ id: person.id, name }} /> },
                            removeRefusal(actor, { roles: person.roles, guarded: person.adminsOnly }) === null && !isSelf && { text: "Remove account", risky: true, window: <RemoveAccount person={{ id: person.id, name, email: person.email, roles: person.roles, keys: person.keys }} /> },
                          ]}
                        />
                      )}
                    </ListTableCell>
                  </ListTableRow>
                );
              })}
            </ListTableBody>
          </ListTable>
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
    </PeopleFrame>
  );
}
