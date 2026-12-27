// What an invitation gives besides its role: staff roles and single permissions for someone on staff, and the tracks
// someone teaches or is a TA of. It can be changed until the invitation is accepted. Only staff see it: the email and the
// page before signing in say the role and nothing else. Server only.

import { z } from "zod";

import type { Db } from "../auth/store";
import { lockFor, NOT_STAFF_NOW } from "../admin/roles";
import { GRANT, grantRefusal, INVITE_PERMISSIONS } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import { extrasSchema, extrasOf, grantInAudit, sameExtras, storedExtras, type GrantExtras } from "./extras";
import { statusWhere } from "./status";

export const grantChangeSchema = z.object({ from: extrasSchema, to: extrasSchema }).strict();

type Result = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };

/** Whoever changes it has to be able to give all of it, and is the one who invited them from then on: accepting it checks them again. */
export async function changeGrant(db: Db, { actorId, invitationId, from, to: asked, now }: { actorId: string; invitationId: string; from: GrantExtras; to: GrantExtras; now: Date }): Promise<Result> {
  const to = extrasOf(asked);
  return db.$transaction(async (tx): Promise<Result> => {
    const who = await lockFor(tx, INVITE_PERMISSIONS, actorId, []);
    if (!who) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const invitation = await tx.invitation.findFirst({ where: { id: invitationId, ...statusWhere("pending", now) }, select: GRANT });
    if (!invitation) return { ok: false, status: 404, message: "This invitation isn't open anymore." };
    const before = storedExtras(invitation);
    const refusal = grantRefusal(who, invitation) ?? grantRefusal(who, { role: invitation.role, ...to });
    if (refusal) return { ok: false, status: 403, message: refusal };
    if (!sameExtras(before, from)) return { ok: false, status: 409, message: "This invitation changed since you opened the page. It shows the latest now, so look again." };
    if (sameExtras(before, to)) return { ok: false, status: 409, message: "It gives this already, so nothing changed." };
    // An accept at the same moment makes this count 0.
    const { count } = await tx.invitation.updateMany({ where: { id: invitationId, ...statusWhere("pending", now) }, data: { ...to, invitedById: actorId } });
    if (count !== 1) return { ok: false, status: 409, message: "This invitation was accepted, revoked or expired just now." };
    await writeAudit(tx, { actorId, action: "invitation.changed", targetType: "invitation", targetId: invitationId, metadata: { role: invitation.role, from: grantInAudit(before), to: grantInAudit(to) } });
    return { ok: true };
  });
}
