import Link from "next/link";

import { SwitchLink } from "@/components/ctp/switch-link";
import { Button } from "@/components/ui/button";
import type { InvitationView } from "@/lib/invitations/service";
import { INVITATION_STATUSES, type InvitationStatus } from "@/lib/invitations/status";
import type { Who } from "@/lib/permissions";

import { InviteButton, PeopleFrame } from "../../people/people-frame";
import { InvitationsTable, STATUS_LABELS } from "../invitations-table";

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
    <PeopleFrame who={actor} current="/admin/invitations/sent" title="Invitations" description="Every invitation that was made, whether or not it was emailed. An open one can be changed or revoked." actions={<InviteButton />}>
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
        <InvitationsTable rows={list.rows} actor={actor} />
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
    </PeopleFrame>
  );
}
