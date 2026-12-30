// What someone has to give back when they leave, for removing an account (remove-account.ts) and
// for taking someone off staff (take-off-staff.ts).

import type { Prisma } from "../../generated/prisma/client";
import type { Router } from "../ai/create-router-key";
import { setKeyState } from "../ai/stop-router-key";
import type { Db, Tx } from "../auth/store";
import { statusWhere } from "../invitations/status";
import { storedAccess } from "../permissions";
import { writeAudit, writeAudits } from "./write-audit";


export type Stopped = { ok: false; status: 403 | 404 | 409 | 502 | 503; message: string; /** It's saved that they left, and only something after that didn't work. */ left?: true };

/** The keys that end with them. A team's key isn't one of these: the team owns it, whoever is on it. */
export const keysOf = async (db: Pick<Db, "routerKey">, userId: string) => (await db.routerKey.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { routerId: true } })).map(({ routerId }) => routerId);

/** Why it stopped, and what has happened by then. `still` is like "The account is still open." */
export function stopped(status: Stopped["status"], why: string, still: string, off: readonly string[]): Stopped {
  const done = off.length === 0 ? "No key was turned off." : `Turned off already: ${off.length === 1 ? "key" : "keys"} ${off.join(", ")}.`;
  return { ok: false, status, message: `${why} ${still} ${done}` };
}

/** Turns off every router key of theirs for good. The router has to say so for each one. Running it again goes on from there. */
export async function turnKeysOff(db: Db, router: Router | null, { actorId, userId, still }: { actorId: string; userId: string; still: string }, fetcher: typeof fetch): Promise<{ ok: true; off: string[] } | Stopped> {
  const keys = await keysOf(db, userId);
  if (keys.length > 0 && !router) return stopped(503, "They have router keys, and turning keys off isn't set up here yet.", still, []);
  const off: string[] = [];
  for (const routerId of keys) {
    const result = await setKeyState(db, router, { actorId, routerId, state: "off" }, fetcher);
    if (!result.ok && result.platform) return stopped(409, `Key ${routerId} is the platform's own. Pick another one for the platform on the Model backends page first.`, still, off);
    // The router says 409 for a key that's off for good already.
    if (!result.ok && (result.status !== 409 || result.over)) {
      return result.status === 404
        ? stopped(502, `The classroom router doesn't have key ${routerId}. If it was deleted there, take it off them on the Keys page, under AI. Then try again.`, still, off)
        : stopped(502, `The classroom router didn't confirm that key ${routerId} is off. Try again in a minute.`, still, off);
    }
    off.push(routerId);
  }
  return { ok: true, off };
}

/** The same, once it's saved that they left. `left` is like "The account is closed." */
export const stillOn = (left: string): Stopped => ({ ok: false, status: 502, left: true, message: `${left} But the classroom router didn't confirm that a model backend of theirs stops when it's full. Look at it under Model backends.` });

export const NOT_STOPPED = "They own a model backend that goes on with CTP's when it's full, and the classroom router didn't confirm that this stopped. Try again in a minute.";

/** Their staff roles and single permissions. */
export async function endStaffAccess(tx: Tx, actorId: string, userId: string): Promise<void> {
  const row = await tx.staffAccess.findUnique({ where: { userId } });
  if (!row) return;
  await tx.staffAccess.delete({ where: { userId } });
  const { staffRoles, extraPermissions } = storedAccess(row);
  if (staffRoles.length + extraPermissions.length > 0) await writeAudit(tx, { actorId, action: "user.staff_access_changed", targetType: "user", targetId: userId, metadata: { from: [...staffRoles, ...extraPermissions], to: [] } });
}

/** Revokes these open invitations, with an entry in the audit log for each. */
export async function revokeInvitations(tx: Tx, actorId: string, where: Prisma.InvitationWhereInput, now: Date): Promise<void> {
  const revoked = await tx.invitation.updateManyAndReturn({
    where: { AND: [statusWhere("pending", now), where] },
    data: { revokedAt: now },
    select: { id: true, role: true, email: true, githubLogin: true },
  });
  await writeAudits(tx, revoked.map(({ id, ...invitation }) => ({ actorId, action: "invitation.revoked", targetType: "invitation", targetId: id, metadata: invitation })));
}
