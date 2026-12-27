import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AuditArea, AuditFilters, AuditPage } from "@/lib/admin/audit-log";
import { cn } from "@/lib/utils";
import { AUDIT_KINDS, auditTime, type AuditEntry, type AuditKind, type AuditOutcome } from "@/lib/admin/audit-words";

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function auditHref(filters: Partial<AuditFilters>): string {
  const params = new URLSearchParams(Object.entries(filters).flatMap(([name, value]) => (value ? [[name, value]] : [])));
  return params.size > 0 ? `/admin/audit?${params}` : "/admin/audit";
}

const OUTCOMES: Record<AuditOutcome, { label: string; variant: "outline" | "secondary" | "destructive"; more?: string }> = {
  happened: { label: "It happened", variant: "outline" },
  refused: { label: "The router refused", variant: "destructive" },
  unknown: { label: "We don't know if it happened", variant: "secondary", more: "The router's answer was unclear, or the platform couldn't write it down. Look at the Keys page, under Tokens, to see how it is now." },
};

function Entry({ entry: { at, parts, details, outcome, note } }: { entry: AuditEntry }) {
  const came = outcome && OUTCOMES[outcome];
  return (
    <li className="grid gap-2 p-4 wrap-anywhere">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
        <p>
          {parts.map((part, index) =>
            typeof part === "string" ? (
              part
            ) : (
              <Link key={index} href={auditHref({ person: part.id })} className="font-medium text-link underline-offset-4 hover:underline">
                {part.name}
              </Link>
            ),
          )}
        </p>
        <time dateTime={at.toISOString()} className="shrink-0 text-sm text-muted-foreground">
          {auditTime(at)}
        </time>
      </div>
      {note && (
        <p className="max-w-prose border-l-2 border-border pl-3 text-sm whitespace-pre-line">
          <span className="text-muted-foreground">Note:</span> {note}
        </p>
      )}
      {came && (
        <div className="grid justify-items-start gap-1 text-sm">
          <Badge variant={came.variant}>{came.label}</Badge>
          {came.more && <p className="text-muted-foreground">{came.more}</p>}
        </div>
      )}
      {details.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {details.map(({ label, value }) => (
            <div key={label} className="flex min-w-0 flex-wrap gap-x-1.5">
              <dt className="text-muted-foreground">{label}:</dt>
              <dd className="min-w-0">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

const AREA_GROUPS = ["Fellows", "Cohorts", "Model backends"] as const;
/** What someone who isn't an Admin reads here. */
const seen = (areas: AuditArea[]) => new Intl.ListFormat("en", { type: "conjunction" }).format([...areas.filter(({ group }) => group === "Fellows").map(({ label }) => label.replace(/^Web|^Data/, (word) => word.toLowerCase())), ...(areas.some(({ group }) => group === "Cohorts") ? ["cohorts"] : [])]);

/** Every change that staff, TAs, instructors or the platform made. Nothing on it changes anything. */
export function AuditView({ page: { entries, older, tooMany, one, areas, area, all }, filters: asked }: { page: AuditPage; filters: AuditFilters }) {
  const filters = { ...asked, area };
  const { person, kind, from, to, before } = filters;
  const filtered = Boolean(person || kind || area || from || to);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Audit log"
        description={`Who changed what, newest first. Times and days are in New York time. Nobody can change or delete an entry here.${all ? "" : areas.length > 0 ? ` You see changes about ${seen(areas)}. Older ones, from before changes were sorted like that, are only for Admins.` : " Your staff roles don't cover anything in it."}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      {/* A new form for a new address, so the boxes always say what's in the list. */}
      <form key={auditHref({ person, kind, area, from, to })} method="get" action="/admin/audit" role="search" aria-label="Audit log" className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
          <Label htmlFor="audit-person">Person</Label>
          <Input id="audit-person" name="person" type="search" defaultValue={person} maxLength={80} aria-describedby="audit-person-note" />
          <p id="audit-person-note" className="text-sm text-muted-foreground">
            {one ? `This is the id of ${one}.` : `${all ? "A name, an email" : "A name"} or a GitHub login. It finds what they did and what was done to them.`}
          </p>
        </div>
        <div className={cn("flex min-w-0 flex-col gap-2", areas.length < 2 && "sm:col-span-2")}>
          <Label htmlFor="audit-kind">Kind</Label>
          <select id="audit-kind" name="kind" defaultValue={kind ?? ""} className={selectClass}>
            <option value="">All kinds</option>
            {(Object.keys(AUDIT_KINDS) as AuditKind[]).map((each) => (
              <option key={each} value={each}>
                {AUDIT_KINDS[each].label}
              </option>
            ))}
          </select>
        </div>
        {areas.length > 1 && (
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="audit-area">About</Label>
            <select id="audit-area" name="area" defaultValue={area} className={selectClass}>
              <option value="">{all ? "Everything" : "Everything you can see"}</option>
              {AREA_GROUPS.filter((group) => areas.some((each) => each.group === group)).map((group) => (
                <optgroup key={group} label={group}>
                  {areas.filter((each) => each.group === group).map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="audit-from">From</Label>
          <Input id="audit-from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="audit-to">To, with that day</Label>
          <Input id="audit-to" name="to" type="date" defaultValue={to} />
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <Button type="submit">Apply</Button>
          {filtered && (
            <Button asChild variant="ghost">
              <Link href="/admin/audit">Clear</Link>
            </Button>
          )}
        </div>
      </form>
      {tooMany ? (
        <EmptyState title="Too many people match" body="Type more of the name, or a whole email or GitHub login." />
      ) : entries.length === 0 ? (
        <EmptyState title="Nothing here" body={before ? "There's nothing older." : filtered ? "Nothing in the log matches. Try fewer filters." : "The first change that someone makes shows up here."} />
      ) : (
        <ol aria-label="Changes" className="divide-y divide-border rounded-lg border border-border">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ol>
      )}
      {before || older ? (
        <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-2">
          {before ? (
            <Button asChild variant="outline">
              <Link href={auditHref({ ...filters, before: "" })}>Back to the newest</Link>
            </Button>
          ) : (
            <span />
          )}
          {older ? (
            <Button asChild variant="outline">
              <Link href={auditHref({ ...filters, before: older })} rel="next">
                Older
              </Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
