// Removing an account (docs/auth.md). First every router key of theirs is turned off, and
// the router has to say so for each one. Then the account is closed in one transaction: they
// can't sign in, and their profile, badges, picture and places go. The user row, their work
// and what they used stay, for staff only (lib/admin/closed-account.ts).
//
// It can stop halfway, with some keys off and the account open. Running it again goes on from there.
// Server only. The route checks that it's staff.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { endOwners } from "../ai/owner-rows";
import type { Router } from "../ai/create-router-key";
import { setKeyState } from "../ai/stop-router-key";
import { forGitHubAccount, gitHubIdsOf, type Db } from "../auth/store";
import type { AvatarStore } from "../avatars/store";
import { statusWhere } from "../invitations/status";
import { rolesOf } from "../roles";
import { loadWho, lockFor, NOT_STAFF_NOW } from "./roles";
import { mayRemove, NOT_THEIRS, PEOPLE_PERMISSIONS } from "./scope";

export const removeAccountSchema = z.object({ userId: z.string().min(1).max(64) }).strict();

type Refused = { ok: false; status: 403 | 404 | 409 | 502 | 503; message: string };
export type RemoveResult = { ok: true; /** The profile doesn't have it anymore, but the file couldn't be deleted. */ pictureLeft: boolean } | Refused;

/** What the audit entry has, so staff can see where someone was, and put them back there by hand. */
export const closedMetadataSchema = z.object({ keys: z.number(), cohorts: z.array(z.string()), sections: z.array(z.string()), organizations: z.array(z.string()) });

const keysOf = async (db: Pick<Db, "routerKey">, userId: string) => (await db.routerKey.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { routerId: true } })).map(({ routerId }) => routerId);

/** Why it stopped, and what has happened by then. */
function stillOpen(status: Refused["status"], why: string, off: string[]): Refused {
  const done = off.length === 0 ? "No key was turned off." : `Turned off already: ${off.length === 1 ? "key" : "keys"} ${off.join(", ")}.`;
  return { ok: false, status, message: `${why} The account is still open. ${done}` };
}

export async function removeAccount(db: Db, { router, pictures, now }: { router: Router | null; pictures: AvatarStore | null; now: Date }, { actorId, userId }: { actorId: string; userId: string }, fetcher: typeof fetch = fetch): Promise<RemoveResult> {
  if (actorId === userId) return { ok: false, status: 409, message: "You can't remove your own account. Ask someone else on staff." };
  const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, role: true, extraRoles: true } });
  if (!user) return { ok: false, status: 404, message: "There's no such account." };
  if (user.status === "CLOSED") return { ok: true, pictureLeft: false };
  // Before any key is off, and again at the end, because either of them can have got other roles meanwhile.
  const who = await loadWho(db, actorId);
  if (!who || !mayRemove(who, rolesOf(user))) return { ok: false, status: 403, message: NOT_THEIRS };

  const keys = await keysOf(db, userId);
  if (keys.length > 0 && !router) return stillOpen(503, "They have router keys, and turning keys off isn't set up here yet.", []);
  const off: string[] = [];
  for (const routerId of keys) {
    const result = await setKeyState(db, router, { actorId, routerId, state: "off" }, fetcher);
    if (!result.ok && result.platform) return stillOpen(409, `Key ${routerId} is the platform's own. Pick another one for the platform on the Model accounts page first.`, off);
    // The router says 409 for a key that's off for good already.
    if (!result.ok && (result.status !== 409 || result.over)) {
      return result.status === 404
        ? stillOpen(502, `The classroom router doesn't have key ${routerId}. If it was deleted there, take it off them on the Keys page, under Tokens. Then try again.`, off)
        : stillOpen(502, `The classroom router didn't confirm that key ${routerId} is off. Try again in a minute.`, off);
    }
    off.push(routerId);
  }

  const closed = await db.$transaction((tx) => close(tx, { actorId, userId, off, now }), { timeout: 20_000 });
  if (!closed.ok) return closed;
  return { ok: true, pictureLeft: closed.avatarKey !== null && !(await deletePicture(pictures, closed.avatarKey)) };
}

async function close(tx: Prisma.TransactionClient, { actorId, userId, off, now }: { actorId: string; userId: string; off: string[]; now: Date }): Promise<{ ok: true; avatarKey: string | null } | Refused> {
  // The same lock as linkKey, and before the one on the accounts as it does. So a key is linked before this
  // and found here, or after this and refused.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
  const who = await lockFor(tx, PEOPLE_PERMISSIONS, actorId, [userId]);
  if (!who) return stillOpen(403, NOT_STAFF_NOW, off);
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      githubLogin: true,
      status: true,
      role: true,
      extraRoles: true,
      profile: { select: { avatarKey: true } },
      cohortMemberships: { select: { cohortId: true } },
      sectionMemberships: { select: { sectionId: true } },
      organizationMemberships: { select: { organizationId: true } },
    },
  });
  if (!user) return { ok: false, status: 404, message: "There's no such account." };
  // Someone else on staff was faster.
  if (user.status === "CLOSED") return { ok: true, avatarKey: null };
  if (!mayRemove(who, rolesOf(user))) return stillOpen(403, NOT_THEIRS, off);
  if ((await keysOf(tx, userId)).some((routerId) => !off.includes(routerId))) return stillOpen(409, "They got another router key just now. Try again.", off);

  const { email, githubLogin } = user;
  const theirGitHub = forGitHubAccount({ githubLogin, githubIds: await gitHubIdsOf(tx, userId) });
  await tx.user.update({ where: { id: userId }, data: { status: "CLOSED", image: null } });
  await tx.session.deleteMany({ where: { userId } });
  // The row stays, so the same GitHub account still leads to this closed one, whatever its email or login is by then.
  await tx.account.updateMany({ where: { userId }, data: { accessToken: null, refreshToken: null, idToken: null, password: null } });
  // Sign-in links that were sent and not used. Their value is JSON with the address in it (lib/auth/verification.ts).
  await tx.$executeRaw`DELETE FROM verifications WHERE strpos(lower(value), ${`"email":${JSON.stringify(email)}`}) > 0`;
  await tx.profile.deleteMany({ where: { userId } });
  await tx.badge.deleteMany({ where: { userId } });
  await endOwners(tx, actorId, { userId: { in: [userId] } });
  await tx.cohortMembership.deleteMany({ where: { userId } });
  await tx.organizationMembership.deleteMany({ where: { userId } });
  // Also a place that was given to their GitHub account and isn't connected yet.
  await tx.sectionMember.deleteMany({ where: { OR: [{ userId }, ...theirGitHub.map((match) => ({ ...match, userId: null }))] } });

  const invitations = await tx.invitation.updateManyAndReturn({
    where: { AND: [statusWhere("pending", now), { OR: [{ email }, ...theirGitHub] }] },
    data: { revokedAt: now },
    select: { id: true, role: true, email: true, githubLogin: true },
  });
  const metadata: z.infer<typeof closedMetadataSchema> = {
    keys: off.length,
    cohorts: user.cohortMemberships.map(({ cohortId }) => cohortId),
    sections: user.sectionMemberships.map(({ sectionId }) => sectionId),
    organizations: user.organizationMemberships.map(({ organizationId }) => organizationId),
  };
  await tx.auditLog.createMany({
    data: [
      { actorId, action: "user.closed", targetType: "user", targetId: userId, metadata },
      ...invitations.map(({ id, ...invitation }) => ({ actorId, action: "invitation.revoked", targetType: "invitation", targetId: id, metadata: invitation })),
    ],
  });
  return { ok: true, avatarKey: user.profile?.avatarKey ?? null };
}

/** After the account is closed: nothing leads to the picture by then, so a file that stays can't be opened. */
async function deletePicture(pictures: AvatarStore | null, key: string): Promise<boolean> {
  try {
    if (!pictures) throw new Error("no store");
    await pictures.delete(key);
    return true;
  } catch {
    console.error("remove account: a picture's file couldn't be deleted");
    return false;
  }
}
