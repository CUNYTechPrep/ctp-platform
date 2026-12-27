// Emails the invitations that staff chose. Someone who may sign in by email gets
// their own link (link.ts). Fellows and staff sign in with GitHub, so theirs
// goes to the sign-in page and says which GitHub account to use.

import { canSignIn } from "../auth/policy";
import { emailsWithAccount, type Db } from "../auth/store";
import { MailerError, invitationMessage, type MailFailure, type Mailer } from "../email";
import { ROLE_LABELS } from "../roles";
import { GRANT, SENDER, senderMayGive } from "../admin/scope";
import { invitationLink } from "./link";
import { statusWhere } from "./status";
import { writeAudit } from "../admin/write-audit";
import { errorCode, logError } from "../observability/log";

/** For an open invitation that lets nobody in. */
const SENDER_CANT = "Whoever sent this invitation can't give that role now. Revoke it and invite them again.";

/** Why nothing more was sent. The next address would fail the same way. */
const STOPPED: Record<Exclude<MailFailure, "undeliverable">, string> = {
  daily_limit: "The platform has sent as many emails as it can today. Send the rest tomorrow.",
  busy: "Too many emails went out at once. Wait a minute, then send the rest.",
  not_configured: "Email isn't set up for this platform yet, so it can't send. The steps are in docs/auth.md.",
  unavailable: "The email service isn't answering. Try the rest again in a few minutes.",
  failed: "The email service returned an error. Try the rest again in a few minutes.",
};

export type EmailInvitationsResult = {
  /** Invitations that were emailed. */
  sent: string[];
  /** Invitations that could not be emailed, each for its own reason. */
  failed: { id: string; message: string }[];
  /** Set when sending stopped early. Those not in sent or failed were not tried. */
  stopped: string | null;
};

export async function emailInvitations(
  db: Db,
  input: { actorId: string; ids: string[]; mailer: Mailer; config: { secret: string; baseURL: string }; now: Date },
): Promise<EmailInvitationsResult> {
  const { actorId, mailer, config, now } = input;
  const ids = [...new Set(input.ids)];
  const rows = await db.invitation.findMany({
    where: { id: { in: ids }, ...statusWhere("pending", now) },
    select: { id: true, email: true, githubLogin: true, ...GRANT, expiresAt: true, invitedBy: SENDER },
  });
  const hasAccount = await emailsWithAccount(db, rows.flatMap(({ email }) => email ?? []));
  const open = new Map(rows.map((row) => [row.id, row]));
  const result: EmailInvitationsResult = { sent: [], failed: [], stopped: null };

  for (const id of ids) {
    const invitation = open.get(id);
    if (!invitation?.email) {
      result.failed.push({ id, message: "This invitation is no longer open." });
      continue;
    }
    const { email, role, githubLogin, expiresAt } = invitation;
    if (!senderMayGive(invitation)) {
      result.failed.push({ id, message: SENDER_CANT });
      continue;
    }
    if (hasAccount.has(email)) {
      result.failed.push({ id, message: "This person already has an account." });
      continue;
    }
    try {
      await mailer.send(
        invitationMessage({
          to: email,
          role: ROLE_LABELS[role],
          expiresAt,
          githubLogin,
          signInUrl: `${config.baseURL}/sign-in`,
          link: canSignIn(role, "magic-link") ? invitationLink(config, id) : null,
        }),
      );
    } catch (error) {
      const { failure } = error instanceof MailerError ? error : new MailerError("failed", null);
      // The failure and the provider's code only, never the address or the link.
      logError("invitations: email not sent", { failure, code: errorCode(error) });
      if (failure === "undeliverable") {
        result.failed.push({ id, message: "Email can't be delivered to this address." });
        continue;
      }
      result.stopped = STOPPED[failure];
      break;
    }
    result.sent.push(id);
    try {
      await writeAudit(db, { actorId, action: "invitation.emailed", targetType: "invitation", targetId: id, metadata: { role, email } });
    } catch {
      logError("invitations: an email was sent, but its audit row was not saved");
      result.stopped = "The last email went out, but the platform couldn't save that it did. Send the rest in a few minutes.";
      break;
    }
  }
  return result;
}
