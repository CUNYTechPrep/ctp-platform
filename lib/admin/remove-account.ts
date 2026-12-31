// Removing an account (docs/auth.md). First every router key of theirs is turned off, and
// the router has to say so for each one. Then the account is closed in one transaction: they
// can't sign in, and their profile, badges, picture and places go. The user row, their work
// and what they used stay, for staff only (lib/admin/closed-account.ts).
//
// It can stop halfway, with some keys off and the account open. Running it again goes on from there.
// Server only. The route checks that it's staff.

import { z } from "zod";

import { endOwners } from "../ai/owner-rows";
import { stopFailovers, stopFailoversOf } from "../ai/staff-failover";
import type { Router } from "../ai/create-router-key";
import { forGitHubAccount, gitHubIdsOf, type Db, type Tx } from "../auth/store";
import type { AvatarStore } from "../avatars/store";
import { endPartnerCohorts } from "../cohorts/partners";
import { rolesOf } from "../roles";
import { endStaffAccess, keysOf, NOT_STOPPED, revokeInvitations, stillOn, stopped, turnKeysOff, type Stopped } from "./leaving";
import { loadWho, lockFor, NOT_STAFF_NOW, otherAdmins } from "./roles";
import { adminsOnly, PEOPLE_PERMISSIONS, removeRefusal } from "./scope";
import { LAST_ADMIN } from "./staff-access";
import { fellowScopes, writeAudit } from "./write-audit";
import { auditNoteSchema } from "./audit-note";
import { logError } from "../observability/log";

export const removeAccountSchema = z.object({ userId: z.string().min(1).max(64), note: auditNoteSchema }).strict();

export type RemoveResult = { ok: true; /** The profile doesn't have it anymore, but the file couldn't be deleted. */ pictureLeft: boolean } | Stopped;

/** What the audit entry has, so staff can see where someone was, and put them back there by hand. */
export const closedMetadataSchema = z.object({ keys: z.number(), cohorts: z.array(z.string()), sections: z.array(z.string()), organizations: z.array(z.string()) });

const STILL = "The account is still open.";

export async function removeAccount(db: Db, { router, backends, pictures, now }: { router: Router | null; /** For the backends they own. */ backends: Router | null; pictures: AvatarStore | null; now: Date }, { actorId, userId, note }: { actorId: string; userId: string; note?: string }, fetcher: typeof fetch = fetch): Promise<RemoveResult> {
  if (actorId === userId) return { ok: false, status: 409, message: "You can't remove your own account. Ask someone else on staff." };
  const user = await db.user.findUnique({ where: { id: userId }, select: { status: true, role: true, extraRoles: true } });
  if (!user) return { ok: false, status: 404, message: "There's no such account." };
  if (user.status === "CLOSED") return { ok: true, pictureLeft: false };
  // Before any key is off, and again at the end, because either of them can have got other roles meanwhile.
  const who = await loadWho(db, actorId);
  const refusal = who ? removeRefusal(who, { roles: rolesOf(user), guarded: (await adminsOnly(db, [userId], now)).has(userId) }) : NOT_STAFF_NOW;
  if (refusal) return { ok: false, status: 403, message: refusal };

  const keys = await turnKeysOff(db, router, { actorId, userId, still: STILL }, fetcher);
  if (!keys.ok) return keys;
  if (!(await stopFailoversOf(db, backends, { actorId, userId }, fetcher))) return stopped(502, NOT_STOPPED, STILL, keys.off);

  const closed = await db.$transaction((tx) => close(tx, { actorId, userId, off: keys.off, now, note }), { timeout: 20_000 });
  if (!closed.ok) return closed;
  const pictureLeft = closed.avatarKey !== null && !(await deletePicture(pictures, closed.avatarKey));
  if (!(await stopFailovers(db, backends, { actorId, backends: closed.had }, fetcher))) return stillOn("The account is closed.");
  return { ok: true, pictureLeft };
}

async function close(tx: Tx, { actorId, userId, off, now, note }: { actorId: string; userId: string; off: string[]; now: Date; note?: string }): Promise<{ ok: true; avatarKey: string | null; /** The backends they owned as staff. */ had: string[] } | Stopped> {
  // The same lock as linkKey, and before the one on the accounts as it does. So a key is linked before this
  // and found here, or after this and refused.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
  const who = await lockFor(tx, PEOPLE_PERMISSIONS, actorId, [userId]);
  if (!who) return stopped(403, NOT_STAFF_NOW, STILL, off);
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      githubLogin: true,
      status: true,
      role: true,
      extraRoles: true,
      staffAccess: { select: { staffRoles: true } },
      profile: { select: { avatarKey: true } },
      cohortMemberships: { select: { cohortId: true } },
      sectionMemberships: { select: { sectionId: true } },
      organizationMemberships: { select: { organizationId: true } },
    },
  });
  if (!user) return { ok: false, status: 404, message: "There's no such account." };
  // Someone else on staff was faster.
  if (user.status === "CLOSED") return { ok: true, avatarKey: null, had: [] };
  const refusal = removeRefusal(who, { roles: rolesOf(user), guarded: (await adminsOnly(tx, [userId], now)).has(userId) });
  if (refusal) return stopped(403, refusal, STILL, off);
  if (user.staffAccess?.staffRoles.includes("ADMIN") && user.status === "ACTIVE" && (await otherAdmins(tx, userId)) === 0) return stopped(409, LAST_ADMIN, STILL, off);
  if ((await keysOf(tx, userId)).some((routerId) => !off.includes(routerId))) return stopped(409, "They got another router key just now. Try again.", STILL, off);

  const { email, githubLogin } = user;
  const theirGitHub = forGitHubAccount({ githubLogin, githubIds: await gitHubIdsOf(tx, userId) });
  await tx.user.update({ where: { id: userId }, data: { status: "CLOSED", image: null } });
  await tx.session.deleteMany({ where: { userId } });
  // The secret of their authenticator app, and with it their backup codes.
  await tx.authenticator.deleteMany({ where: { userId } });
  // The row stays, so the same GitHub account still leads to this closed one, whatever its email or login is by then.
  await tx.account.updateMany({ where: { userId }, data: { accessToken: null, refreshToken: null, idToken: null, password: null } });
  // Sign-in links that were sent and not used. Their value is JSON with the address in it (lib/auth/verification.ts).
  await tx.$executeRaw`DELETE FROM verifications WHERE strpos(lower(value), ${`"email":${JSON.stringify(email)}`}) > 0`;
  await tx.profile.deleteMany({ where: { userId } });
  await tx.badge.deleteMany({ where: { userId } });
  // What they ranked was for putting teams together, and so was the answer about class credit. The rest of their pitch is homework, and that stays.
  await tx.projectVote.deleteMany({ where: { userId } });
  await tx.projectPitch.updateMany({ where: { userId, credit: { not: null } }, data: { credit: null } });
  await tx.promotionNote.deleteMany({ where: { userId } });
  // The answers to their weekly entries, with what each part said before. The entries stay as they are now, with the rest of their homework.
  await tx.evidenceFeedback.deleteMany({ where: { submission: { userId } } });
  await tx.attendanceMark.deleteMany({ where: { userId } });
  await tx.attendanceException.deleteMany({ where: { userId } });
  // That they asked, and what came of it, stays with their homework. Why they asked doesn't.
  await tx.excuseRequest.updateMany({ where: { userId }, data: { reason: "" } });
  await tx.standupNote.deleteMany({ where: { userId } });
  // What they wrote down about a teammate stays, without who wrote it.
  await tx.standupNote.updateMany({ where: { writtenById: userId }, data: { writtenById: null } });
  // The same for notes about teams.
  await tx.teamNote.updateMany({ where: { authorId: userId }, data: { authorId: null } });
  await tx.teamNote.updateMany({ where: { followedUpById: userId }, data: { followedUpById: null } });
  // The same for what they wrote for their team's sprints.
  await tx.teamSprint.updateMany({ where: { plannedById: userId }, data: { plannedById: null } });
  await tx.teamSprint.updateMany({ where: { retroById: userId }, data: { retroById: null } });
  await tx.teamSprint.updateMany({ where: { closedById: userId }, data: { closedById: null } });
  await tx.routerKey.updateMany({ where: { userId }, data: { name: null } });
  const had = await endOwners(tx, actorId, { userId: { in: [userId] } });
  await endPartnerCohorts(tx, actorId, [userId]);
  const tracks = await fellowScopes(tx, userId);
  await tx.cohortMembership.deleteMany({ where: { userId } });
  await tx.organizationMembership.deleteMany({ where: { userId } });
  await tx.teamMember.updateMany({ where: { userId, leftAt: null }, data: { leftAt: now } });
  // Also a place that was given to their GitHub account and isn't connected yet.
  await tx.sectionMember.deleteMany({ where: { OR: [{ userId }, ...theirGitHub.map((match) => ({ ...match, userId: null }))] } });

  // The ones for them, and the ones they sent.
  await revokeInvitations(tx, actorId, { OR: [{ email }, { invitedById: userId }, ...theirGitHub] }, now);
  await endStaffAccess(tx, actorId, userId);
  await tx.teachingTracks.deleteMany({ where: { userId } });
  const metadata: z.infer<typeof closedMetadataSchema> = {
    keys: off.length,
    cohorts: user.cohortMemberships.map(({ cohortId }) => cohortId),
    sections: user.sectionMemberships.map(({ sectionId }) => sectionId),
    organizations: user.organizationMemberships.map(({ organizationId }) => organizationId),
  };
  await writeAudit(tx, { actorId, action: "user.closed", targetType: "user", targetId: userId, metadata, note }, tracks);
  return { ok: true, avatarKey: user.profile?.avatarKey ?? null, had };
}

/** After the account is closed: nothing leads to the picture by then, so a file that stays can't be opened. */
async function deletePicture(pictures: AvatarStore | null, key: string): Promise<boolean> {
  try {
    if (!pictures) throw new Error("no store");
    await pictures.delete(key);
    return true;
  } catch {
    logError("people.picture.not_deleted");
    return false;
  }
}
