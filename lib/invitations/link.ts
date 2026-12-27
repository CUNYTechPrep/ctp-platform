// The link in an invitation email. It holds the invitation's id and a signature
// made with the app's secret, so nothing has to be stored. It works while the
// invitation is open and the person has no account yet: signing in for the first
// time, revoking the invitation or its end date all end the link.
//
// Opening the link only shows a page. The sign-in starts when the person presses
// the button there (POST /api/invite), so a mail scanner that opens every link
// can't use it up. What's private in an address comes after the ? (docs/observability.md).

import { createHmac, timingSafeEqual } from "node:crypto";

import { canSignIn } from "../auth/policy";
import { emailsWithAccount, type Db } from "../auth/store";
import { statusWhere } from "./status";

const sign = (secret: string, invitationId: string) => createHmac("sha256", secret).update(`invitation-link:${invitationId}`).digest("hex");

export function invitationLink(config: { secret: string; baseURL: string }, invitationId: string): string {
  return `${config.baseURL}/invite?link=${encodeURIComponent(invitationId)}-${sign(config.secret, invitationId)}`;
}

/** The invitation id in a link's token, or null when we didn't make the token. */
export function readInvitationToken(secret: string, token: string): string | null {
  const split = token.lastIndexOf("-");
  if (split < 1) return null;
  const id = token.slice(0, split);
  const given = Buffer.from(token.slice(split + 1));
  const expected = Buffer.from(sign(secret, id));
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}

/** The invitation behind this link, or null when the link isn't ours or has ended. */
export async function invitationForToken(db: Db, secret: string, token: string, now: Date): Promise<{ id: string; email: string } | null> {
  const id = readInvitationToken(secret, token);
  if (!id) return null;
  const invitation = await db.invitation.findFirst({ where: { id, ...statusWhere("pending", now) }, select: { email: true, role: true } });
  if (!invitation?.email || !canSignIn(invitation.role, "magic-link")) return null;
  // An invitation for someone who has an account is never accepted, so without this its link would go on working.
  return (await emailsWithAccount(db, [invitation.email])).has(invitation.email) ? null : { id, email: invitation.email };
}
