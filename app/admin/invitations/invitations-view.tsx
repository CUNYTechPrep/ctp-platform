import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { RoleBadge } from "@/components/ctp/role-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { InvitationView } from "@/lib/invitations/service";
import { INVITATION_STATUSES, type InvitationStatus } from "@/lib/invitations/status";

import { InvitationForm } from "./invitation-form";
import { RevokeInvitationButton } from "./revoke-invitation-button";

const STATUS_LABELS: Record<InvitationStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

// The list's link for a status filter and page; the page also uses it to redirect past the last page.
export function invitationsHref(nextStatus: InvitationStatus | undefined, nextPage = 1): string {
  const query = new URLSearchParams();
  if (nextStatus) query.set("status", nextStatus);
  if (nextPage > 1) query.set("page", String(nextPage));
  const text = query.toString();
  return text ? `/admin/invitations?${text}` : "/admin/invitations";
}

export type InvitationsViewProps = {
  status: InvitationStatus | undefined;
  list: { total: number; page: number; rows: InvitationView[] };
  pageCount: number;
  options: { cohorts: { id: string; name: string }[]; organizations: { id: string; name: string }[] };
};

// The admin invitations page's content: the create form, the status filter and the
// list. The page checks the role and loads the data; this component only lays it out
// (also used in Storybook).
export function InvitationsView({ status, list, pageCount, options }: InvitationsViewProps) {
  const linkFor = invitationsHref;

return (
  <div className="flex flex-col gap-8">
    <PageHeader
      title="Invitations"
      description="Invitations give a person a role when they first sign in. Every create and revoke is recorded in the audit log."
      actions={
        <Button asChild variant="outline">
          <Link href="/admin">Back to admin</Link>
        </Button>
      }
    />

    <Card>
      <CardHeader>
        <CardTitle>Create an invitation</CardTitle>
        <CardDescription>Give an email, a GitHub login, or both. Blocking problems stop the invitation; warnings are shown before you send.</CardDescription>
      </CardHeader>
      <CardContent>
        <InvitationForm cohorts={options.cohorts} organizations={options.organizations} />
      </CardContent>
    </Card>

    <section aria-labelledby="invitations-list-heading" className="flex flex-col gap-4">
      <h2 id="invitations-list-heading" className="font-heading text-xl font-semibold">All invitations</h2>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant={status ? "outline" : "secondary"} aria-current={status ? undefined : "page"}>
          <Link href={linkFor(undefined)}>All</Link>
        </Button>
        {INVITATION_STATUSES.map((value) => (
          <Button key={value} asChild size="sm" variant={status === value ? "secondary" : "outline"} aria-current={status === value ? "page" : undefined}>
            <Link href={linkFor(value)}>{STATUS_LABELS[value]}</Link>
          </Button>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.total} {list.total === 1 ? "invitation" : "invitations"}
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Cohort</TableHead>
              <TableHead>Organization</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead>Invited by</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No invitations match this filter.</TableCell>
              </TableRow>
            ) : null}
            {list.rows.map((row) => {
              const who = row.email ?? `@${row.githubLogin}`;
              return (
                <TableRow key={row.id}>
                  <TableCell className="max-w-56">
                    <div className="flex flex-col">
                      {row.email ? <span className="truncate">{row.email}</span> : null}
                      {row.githubLogin ? <span className="text-muted-foreground">GitHub: @{row.githubLogin}</span> : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <RoleBadge role={row.role} />
                  </TableCell>
                  <TableCell>{row.cohort?.name ?? "None"}</TableCell>
                  <TableCell>{row.organization?.name ?? "None"}</TableCell>
                  <TableCell>
                    <Badge variant={row.status === "pending" ? "default" : "outline"}>{STATUS_LABELS[row.status]}</Badge>
                  </TableCell>
                  <TableCell>{dateFormat.format(row.expiresAt)}</TableCell>
                  <TableCell>{row.invitedBy}</TableCell>
                  <TableCell className="text-right">
                    {row.status === "pending" ? <RevokeInvitationButton id={row.id} who={who} /> : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Button asChild variant="outline"><Link href={linkFor(status, list.page - 1)} rel="prev">Previous</Link></Button>
          ) : <span />}
          <span className="text-sm text-muted-foreground">Page {list.page} of {pageCount}</span>
          {list.page < pageCount ? (
            <Button asChild variant="outline"><Link href={linkFor(status, list.page + 1)} rel="next">Next</Link></Button>
          ) : <span />}
        </nav>
      ) : null}
    </section>
  </div>
);
}
