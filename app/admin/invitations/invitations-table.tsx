import { RoleBadge } from "@/components/ctp/role-badge";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { grantRefusal } from "@/lib/admin/scope";
import { accessInWords } from "@/lib/admin/staff-access";
import { teachingInWords } from "@/lib/admin/teaching-change";
import { accessOf, teachingOf } from "@/lib/invitations/extras";
import type { InvitationView } from "@/lib/invitations/service";
import type { InvitationStatus } from "@/lib/invitations/status";
import type { Who } from "@/lib/permissions";
import { isTeachingRole } from "@/lib/teaching";

import { ChangeGrant } from "./change-grant";
import { RevokeInvitationButton } from "./revoke-invitation-button";

export const STATUS_LABELS: Record<InvitationStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

/** What it gives besides the role. */
const goesWith = ({ role, extras }: InvitationView) => [role === "STAFF" ? accessInWords(accessOf(extras)) : "", teachingInWords(teachingOf(extras))].filter(Boolean);

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

/** Invitations, with what the one who looks may do about each open one. */
export function InvitationsTable({ rows, actor }: { rows: InvitationView[]; /** What the one who looks may do. */ actor: Who }) {
  return (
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
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No invitations match this filter.</TableCell>
            </TableRow>
          ) : null}
          {rows.map((row) => {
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
  );
}
