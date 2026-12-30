"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { EMAIL_BATCH_MAX } from "@/lib/invitations/schema";
import type { EmailInvitationsResult } from "@/lib/invitations/send";
import type { EmailableInvitation } from "@/lib/invitations/service";
import { ROLE_LABELS } from "@/lib/roles";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

type Outcome = { sent: number; failed: { email: string; message: string }[]; stopped: string | null; /** An answer was lost, so more may have been emailed than we counted. */ unsure: boolean };

// Staff choose which open invitations to email. Nobody is chosen to begin with.
export function EmailInvitations({ invitations }: { invitations: EmailableInvitation[] }) {
  const router = useRouter();
  const listId = useId();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  // Someone who signed in or was revoked since is no longer on the list.
  const ids = invitations.filter(({ id }) => chosen.has(id)).map(({ id }) => id);
  const notEmailed = invitations.filter(({ emailedAt }) => !emailedAt).map(({ id }) => id);
  const sending = progress !== null;

  function choose(id: string, on: boolean) {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  }

  async function send() {
    const emailOf = new Map(invitations.map(({ id, email }) => [id, email]));
    const left = new Set(ids);
    const result: Outcome = { sent: 0, failed: [], stopped: null, unsure: false };
    setOutcome(null);
    setProgress(0);
    try {
      for (let start = 0; start < ids.length && !result.stopped; start += EMAIL_BATCH_MAX) {
        const response = await fetch("/api/admin/invitations/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ ids: ids.slice(start, start + EMAIL_BATCH_MAX) }),
        });
        const body = (await response.json().catch(() => null)) as (EmailInvitationsResult & { message?: string }) | null;
        if (!response.ok || !body) {
          result.stopped = body?.message ?? "Something went wrong. Reload the page to see who was emailed before you try again.";
          result.unsure = !body?.message;
          break;
        }
        for (const id of body.sent) left.delete(id);
        result.sent += body.sent.length;
        result.failed.push(...body.failed.map(({ id, message }) => ({ email: emailOf.get(id) ?? "", message })));
        result.stopped = body.stopped;
        setProgress(start + EMAIL_BATCH_MAX);
      }
    } catch {
      result.stopped = "The connection dropped. Reload the page to see who was emailed before you try again.";
      result.unsure = true;
    }
    // Those who were not emailed stay chosen.
    setChosen(left);
    setProgress(null);
    setOutcome(result);
    if (result.sent > 0) toast.success(`Emailed ${people(result.sent)}`);
    router.refresh();
  }

  if (invitations.length === 0) {
    return <p className="text-sm text-muted-foreground">Nobody has an open invitation with an email address.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={sending || notEmailed.length === 0} onClick={() => setChosen(new Set(notEmailed))}>
          Choose everyone not emailed yet ({notEmailed.length})
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={sending || ids.length === 0} onClick={() => setChosen(new Set())}>
          Clear
        </Button>
      </div>
      <ul aria-label="Open invitations" className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {invitations.map(({ id, email, role, emailedAt }) => (
          <li key={id} className="flex items-center gap-3 px-4 py-2">
            <Checkbox
              id={`${listId}-${id}`}
              checked={chosen.has(id)}
              disabled={sending}
              onCheckedChange={(on) => choose(id, on === true)}
              aria-describedby={`${listId}-${id}-about`}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <Label htmlFor={`${listId}-${id}`} className="break-all">
                {email}
              </Label>
              <span id={`${listId}-${id}-about`} className="text-sm text-muted-foreground">
                {ROLE_LABELS[role]}, {emailedAt ? `emailed ${dateFormat.format(emailedAt)}` : "not emailed yet"}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {outcome && (outcome.failed.length > 0 || outcome.stopped) ? (
        <Alert variant="destructive">
          <AlertTitle>
            {outcome.unsure ? "We can't tell who was emailed" : outcome.sent > 0 ? `${people(outcome.sent)} emailed, but not everyone` : "Nobody was emailed"}
          </AlertTitle>
          <AlertDescription>
            {outcome.stopped ? <p>{outcome.stopped}</p> : null}
            {outcome.failed.map(({ email, message }) => (
              <p key={email}>
                {email}: {message}
              </p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      <div>
        <Button type="button" disabled={sending || ids.length === 0} onClick={() => void send()}>
          {sending ? `Emailing ${Math.min(progress, ids.length)} of ${ids.length}...` : ids.length > 0 ? `Email ${people(ids.length)}` : "Email invitations"}
        </Button>
      </div>
    </div>
  );
}
