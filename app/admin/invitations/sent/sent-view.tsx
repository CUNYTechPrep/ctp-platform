import Link from "next/link";

import { RoleBadge } from "@/components/ctp/role-badge";
import { SwitchLink } from "@/components/ctp/switch-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { InvitationView } from "@/lib/invitations/service";
import { INVITATION_STATUSES, type InvitationStatus } from "@/lib/invitations/status";
import { grantRefusal } from "@/lib/admin/scope";
import { accessInWords } from "@/lib/admin/staff-access";
import { teachingInWords } from "@/lib/admin/teaching-change";
import { accessOf, teachingOf } from "@/lib/invitations/extras";
import type { Who } from "@/lib/permissions";
import { isTeachingRole } from "@/lib/teaching";

import { ChangeGrant } from "../change-grant";
import { InvitationsFrame } from "../invitations-frame";
import { RevokeInvitationButton } from "../revoke-invitation-button";

const STATUS_LABELS: Record<InvitationStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

/** What it gives besides the role. */
const goesWith = ({ role, extras }: InvitationView) => [role === "STAFF" ? accessInWords(accessOf(extras)) : "", teachingInWords(teachingOf(extras))].filter(Boolean);

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

// The list's link for a status filter and page; the page also uses it to redirect past the last page.
export function invitationsHref(nextStatus: InvitationStatus | undefined, nextPage = 1): string {
  const query = new URLSearchParams();
  if (nextStatus) query.set("status", nextStatus);
  if (nextPage > 1) query.set("page", String(nextPage));
  const text = query.toString();
  return text ? `/admin/invitations/sent?${text}` : "/admin/invitations/sent";
}

export type SentViewProps = {
  status: InvitationStatus | undefined;
  list: { total: number; page: number; rows: InvitationView[] };
  pageCount: number;
  /** What the one who looks may do. */
  actor: Who;
};

/** Every invitation, with a filter by status. */
export function SentView({ status, list, pageCount, actor }: SentViewProps) {
  return (
    <InvitationsFrame current="/admin/invitations/sent" title="Sent invitations" description="Every invitation that was made, whether or not it was emailed. An open one can be changed or revoked.">
      <div className="flex min-w-0 flex-col gap-4">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant={status ? "outline" : "secondary"} aria-current={status ? undefined : "page"}>
            <SwitchLink href={invitationsHref(undefined)}>All</SwitchLink>
          </Button>
          {INVITATION_STATUSES.map((value) => (
            <Button key={value} asChild size="sm" variant={status === value ? "secondary" : "outline"} aria-current={status === value ? "page" : undefined}>
              <SwitchLink href={invitationsHref(value)}>{STATUS_LABELS[value]}</SwitchLink>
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
                      {goesWith(row).map((words) => <p key={words} className="mt-1 max-w-56 text-sm whitespace-normal text-muted-foreground">{words}</p>)}
                    </TableCell>
                    <TableCell>{row.cohort?.name ?? "None"}</TableCell>
                    <TableCell>{row.organization?.name ?? "None"}</TableCell>
                    <TableCell>
                      <Badge variant={row.status === "pending" ? "default" : "outline"}>{STATUS_LABELS[row.status]}</Badge>
                      {row.status === "pending" && !row.works && <p className="mt-1 max-w-56 text-sm whitespace-normal text-muted-foreground">Doesn&apos;t work anymore, because whoever sent it can&apos;t give this role now. Revoke it and invite them again.</p>}
                    </TableCell>
                    <TableCell>{dateFormat.format(row.expiresAt)}</TableCell>
                    <TableCell>{row.invitedBy}</TableCell>
                    <TableCell className="text-right">
                      {row.status === "pending" && grantRefusal(actor, { role: row.role, ...row.extras }) === null ? (
                        <div className="flex justify-end gap-1">
                          {(row.role === "STAFF" || isTeachingRole(row.role)) && <ChangeGrant id={row.id} who={who} role={row.role} extras={row.extras} actor={actor} />}
                          <RevokeInvitationButton id={row.id} who={who} />
                        </div>
                      ) : null}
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
              <Button asChild variant="outline"><Link href={invitationsHref(status, list.page - 1)} rel="prev">Previous</Link></Button>
            ) : <span />}
            <span className="text-sm text-muted-foreground">Page {list.page} of {pageCount}</span>
            {list.page < pageCount ? (
              <Button asChild variant="outline"><Link href={invitationsHref(status, list.page + 1)} rel="next">Next</Link></Button>
            ) : <span />}
          </nav>
        ) : null}
      </div>
    </InvitationsFrame>
  );
}
