import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { FellowBadges } from "@/components/ctp/fellow-badges";
import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead, opensRow } from "@/components/ctp/list-table";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { badgesForStaff, levelLabel, ROLE_BADGES, roleBadgeLabel } from "@/lib/badges/badges";
import { fellowHref, fellowsHref, NO_FILTERS, type BadgeFilters } from "@/lib/badges/filters";
import { MOST_LATE } from "@/lib/badges/ready";
import { entriesInWords } from "@/lib/badges/standing";
import type { listBadgeHolders } from "@/lib/badges/service";
import { NO_NAME } from "@/lib/profiles/name";
import { TRACK_LABELS } from "@/lib/permissions";
import { rolesInWords } from "@/lib/roles";

import { ChangeBadges } from "./change-badges";

export type BadgeList = Awaited<ReturnType<typeof listBadgeHolders>>;

export function FellowsView({ list, filters, pageCount, teaches = false, byItself = false }: { /** The page picked who's ready to review, and nobody asked for that. */ byItself?: boolean; /** An instructor now, who also sees who's worth a check-in. */ teaches?: boolean; list: BadgeList; filters: BadgeFilters; pageCount: number }) {
  const { q, section, missing, ready, shown, check, noStar, role } = filters;
  const to = (change: Partial<BadgeFilters>) => fellowsHref({ ...filters, ...change }, 1);
  // Another class or page is still what the page picked, and not something they asked for.
  const toClass = (id: string) => fellowsHref({ ...filters, section: id }, 1, byItself);
  const isFiltered = q !== "" || section !== "" || missing || ready || check || noStar || role !== "";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Fellows"
        description="Open a fellow to read their entries and homework, and to move their level. Every fellow starts at FE1, and decides which badges their profile shows."
      />
      <form method="get" action="/fellows" role="search" className="flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-col gap-2 sm:w-80">
          <Label htmlFor="badges-q">Name or GitHub login</Label>
          <Input id="badges-q" name="q" type="search" defaultValue={q} maxLength={80} />
        </div>
        {section && <input type="hidden" name="section" value={section} />}
        {missing && <input type="hidden" name="missing" value="1" />}
        {/* Without this a search from the first page would miss everyone who isn't ready. */}
        {ready && !byItself && <input type="hidden" name="ready" value={shown ? "2" : "1"} />}
        {role && <input type="hidden" name="role" value={role.toLowerCase()} />}
        {noStar && <input type="hidden" name="star" value="0" />}
        {check && <input type="hidden" name="check" value="1" />}
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {(list.sections.length > 0 || section || missing || ready || check || noStar || role) && (
        <div className="flex flex-col gap-3">
          {(list.sections.length > 1 || section) && <FilterLinks label="Class" options={[{ href: toClass(""), text: "All", current: section === "" }, ...list.sections.map(({ id, name }) => ({ href: toClass(id), text: name, current: id === section }))]} />}
          <FilterLinks
            label="Show"
            options={[
              { href: to({ missing: false, ready: false, shown: false, check: false, noStar: false, role: "" }), text: "Everyone", current: !missing && !ready && !check && !noStar && !role },
              { href: to({ missing: true, ready: false, shown: false, check: false, noStar: false, role: "" }), text: "Missing an entry", current: missing },
              ...(list.sprints || ready ? [{ href: to({ missing: false, ready: true, shown: false, check: false, noStar: false, role: "" }), text: "Ready to review", current: ready && !shown }, { href: to({ missing: false, ready: true, shown: true, check: false, noStar: false, role: "" }), text: "Ready, with the evidence", current: shown }] : []),
              ...(list.sprints || role ? [{ href: to({ missing: false, ready: false, shown: false, check: false, noStar: false, role: "ANY" }), text: "Role badge to give", current: role !== "" }] : []),
              ...(list.sprints || noStar ? [{ href: to({ missing: false, ready: false, shown: false, check: false, noStar: true, role: "" }), text: "No North Star yet", current: noStar }] : []),
              ...(teaches ? [{ href: to({ missing: false, ready: false, shown: false, check: true, noStar: false, role: "" }), text: "Worth a check-in", current: check }] : []),
            ]}
          />
          {role && (
            <>
              <FilterLinks label="Role" options={(["ANY", ...ROLE_BADGES] as const).map((one) => ({ href: to({ role: one }), text: one === "ANY" ? "All roles" : roleBadgeLabel(one), current: one === role }))} />
              <p className="max-w-prose">They met what the role asks for in a sprint that&apos;s over, and don&apos;t have its badge. Open a fellow to give it. Someone leaves this list once you give it, or say that it isn&apos;t for this sprint.</p>
            </>
          )}
          {noStar && <p className="max-w-prose">Their newest note has no North Star, or they have no note yet. It&apos;s a sentence or two about how they get to FE4 with their team, and you write it in the note after each sprint.</p>}
          {check && <p className="max-w-prose">Someone wrote twice in a row that no one helped, had nothing accepted in the last sprint, or is still at FE1 after the Week 10 call. It&apos;s a reason to ask how it&apos;s going, and not a score. Fellows don&apos;t see this.</p>}
          {ready && (
            <div className="grid max-w-prose gap-1">
              <p>Everything that&apos;s due is turned in or excused, and no more than {MOST_LATE} came in late in the last two sprints. {shown ? "Every part has accepted evidence for the next level, and they kept showing the one they have. The call is still yours." : "Whether the evidence is there is your call."}</p>
              <p>In the last sprint, they were in every class or excused, with the camera on when it was remote. A class that isn&apos;t confirmed yet holds nobody back.</p>
              <p className="text-muted-foreground">Someone you move up leaves this list until the next sprint is over.</p>
            </div>
          )}
        </div>
      )}
      {list.rows.length === 0 ? (
        <EmptyState
          title={q ? "Nobody by that name" : role ? "No role badge to give right now" : check ? "Nobody right now" : noStar ? "Everyone has a North Star" : missing ? "Nobody is missing an entry" : shown ? "Nobody has it all yet" : ready ? "Nobody to review right now" : isFiltered ? "Nobody here" : "No fellows yet"}
          body={q ? "Try a part of the name, or their GitHub login. The other filters count too." : role ? "Fellows are here once a sprint is over and they met everything that their role asks for." : check ? "Nothing stands out. You can still ask." : noStar ? "Each new note starts with the one from the note before." : missing ? "Every entry that's due is turned in or excused." : shown ? "Fellows are here once you or their TA accepted all four parts at the next level. Open Ready to review to read entries." : ready ? "Fellows are here once a sprint is over, everything that's due is in, and you haven't moved them up since." : isFiltered ? "Pick another class, or see all of them." : "Fellows are here once they have signed in."}
          action={isFiltered ? <Button asChild variant="outline"><Link href={fellowsHref(NO_FILTERS, 1)}>Show everyone</Link></Button> : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <ListTable>
            <ListTableHeader>
              <ListTableRow>
                <ListTableHead>Name</ListTableHead>
                <ListTableHead>Badges</ListTableHead>
                <ListTableHead>About</ListTableHead>
                <ListTableHead>Weekly entries</ListTableHead>
                <ListTableHead>
                  <span className="sr-only">Change</span>
                </ListTableHead>
              </ListTableRow>
            </ListTableHeader>
            <ListTableBody>
              {list.rows.map((person) => {
                const name = person.name.trim() || person.githubLogin || NO_NAME;
                const about = [person.roles.includes("FELLOW") ? null : rolesInWords(person.roles), person.githubLogin, ...person.tracks.map((track) => TRACK_LABELS[track]), ...person.cohorts].filter(Boolean);
                return (
                  <ListTableRow key={person.id}>
                    <ListTableRowHead place="first">
                      {person.mine ? (
                        <Link href={fellowHref(person.id, filters, "week")} className={`text-link underline underline-offset-4 ${opensRow}`}>
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </ListTableRowHead>
                    <ListTableCell place="first">
                      <FellowBadges badges={badgesForStaff(person.badges)} size="small" />
                      {person.toGive.map(({ teamId, team, sprint, role: met }) => <p key={`${teamId} ${sprint} ${met}`}>Met {roleBadgeLabel(met)} in Sprint {sprint}, {team}</p>)}
                    </ListTableCell>
                    <ListTableCell place="line" className="text-muted-foreground">{about.join(" · ")}</ListTableCell>
                    <ListTableCell place="line">
                      {person.entries && (
                        <>
                          <p className="max-sm:inline">{entriesInWords(person.entries)}</p>
                          <p className="text-muted-foreground max-sm:inline max-sm:before:content-['_·_']">
                            {person.entries.section}
                            {person.entries.last !== null && ` · Last one: week ${person.entries.last}`}
                          </p>
                          {check && person.checkIns.map((why) => <p key={why}>{why}</p>)}
                          {ready && person.toward?.next && (
                            <p>
                              {person.toward.parts.filter(({ week }) => week !== null).length} of 4 parts accepted for {levelLabel(person.toward.next)}
                            </p>
                          )}
                        </>
                      )}
                    </ListTableCell>
                    <ListTableCell place="end" className="text-right">
                      {person.mine && <ChangeBadges userId={person.id} name={name} badges={person.badges} isFellow={person.roles.includes("FELLOW")} />}
                    </ListTableCell>
                  </ListTableRow>
                );
              })}
            </ListTableBody>
          </ListTable>
        </div>
      )}
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={fellowsHref(filters, list.page - 1, byItself)} rel="prev">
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
              <Link href={fellowsHref(filters, list.page + 1, byItself)} rel="next">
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
