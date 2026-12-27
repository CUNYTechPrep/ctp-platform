// Whose account, invitation or key someone on staff may change. lib/permissions.ts says what they
// may do, and this says to whom: a fellow belongs to the staff of their track.

import type { Prisma } from "../../generated/prisma/client";
import { forGitHubAccount, type Db } from "../auth/store";
import { goingOn, looksAfter } from "../going-on";
import { can, canLookAfter, fellowsOf, STAFF_ACCESS, storedAccess, type Permission, type TrackName, type Who } from "../permissions";
import { ROLES, rolesOf, type Role } from "../roles";

type Reads = Db | Prisma.TransactionClient;

export const OTHER_TRACK = "Only the staff of this fellow's track can do this.";
export const NOT_THEIRS = "Your staff roles don't cover this.";

const FOR_ROLE = (role: Role): Permission => (role === "STAFF" ? "staff.manage" : role === "FELLOW" ? "people.fellows" : "people.others");

/** Any of these opens the pages and routes for inviting people and changing accounts. What for is checked for each one. */
export const PEOPLE_PERMISSIONS = ["people.others", "people.fellows", "staff.manage"] as const satisfies readonly Permission[];
/** The same for router keys. */
export const KEY_PERMISSIONS = ["web_dev.fellows", "data_science.fellows", "keys.staff"] as const satisfies readonly Permission[];
export const TRACK_FELLOWS = ["web_dev.fellows", "data_science.fellows"] as const satisfies readonly Permission[];

/** May look at who works with a track. */
export const TRACK_PEOPLE = [...TRACK_FELLOWS, "web_dev.staff", "data_science.staff"] as const satisfies readonly Permission[];

/** May look at the cohorts. The staff of a track say who's in it, and `cohorts.manage` is for the rest. */
export const COHORT_PEOPLE = ["cohorts.manage", ...TRACK_FELLOWS] as const satisfies readonly Permission[];

export const canAny = (who: Who, permissions: readonly Permission[]) => permissions.some((permission) => can(who, permission));

/** May give or take this role, or invite someone with it. */
export const mayGiveRole = (who: Who, role: Role) => can(who, FOR_ROLE(role));
export const rolesToGive = (who: Who) => ROLES.filter((role) => mayGiveRole(who, role));
/** Only the roles that change count. */
export const mayChangeRoles = (who: Who, from: readonly Role[], to: readonly Role[]) => [...from, ...to].filter((role) => from.includes(role) !== to.includes(role)).every((role) => mayGiveRole(who, role));

export const ONLY_ADMINS = "Only an Admin can change this account.";

/** The accounts among these that only an Admin may change or remove: anyone on staff, a TA or an instructor now, or the owner of a model account. */
export async function adminsOnly(db: Reads, userIds: readonly string[], now: Date): Promise<Set<string>> {
  const users = await db.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, role: true, extraRoles: true, githubLogin: true, staffAccess: { select: { userId: true } }, accounts: { where: { providerId: "github" }, select: { accountId: true } }, _count: { select: { ownsBackends: true, sectionMemberships: { where: looksAfter(now) } } } },
  });
  // A place that was given to their GitHub account counts before they open the homework, too.
  const theirs = users.flatMap(({ id, githubLogin, accounts }) => forGitHubAccount({ githubLogin: githubLogin?.toLowerCase() ?? null, githubIds: accounts.map(({ accountId }) => accountId) }).map((match) => ({ id, match })));
  const waiting = theirs.length === 0 ? [] : await db.sectionMember.findMany({ where: { AND: [looksAfter(now), { userId: null, OR: theirs.map(({ match }) => match) }] }, select: { githubLogin: true, githubId: true } });
  return new Set(
    users
      .filter((user) => {
        const [ids, login] = [user.accounts.map(({ accountId }) => accountId), user.githubLogin?.toLowerCase()];
        return rolesOf(user).includes("STAFF") || user.staffAccess !== null || user._count.ownsBackends + user._count.sectionMemberships > 0 || waiting.some((place) => (place.githubId === null ? place.githubLogin === login : ids.includes(place.githubId)));
      })
      .map(({ id }) => id),
  );
}

/** Why this person may not change that account's roles or places, or null. `guarded` is what adminsOnly() says. */
export const changeRefusal = (who: Who, { from, to, guarded }: { from: readonly Role[]; to: readonly Role[]; guarded: boolean }) => (guarded && !can(who, "staff.manage") ? ONLY_ADMINS : mayChangeRoles(who, from, to) ? null : NOT_THEIRS);
/** The same for removing an account with these roles. */
export const removeRefusal = (who: Who, { roles, guarded }: { roles: readonly Role[]; guarded: boolean }) => changeRefusal(who, { from: roles, to: [], guarded });

/** Whoever sent an invitation, to see if it still works. */
export const SENDER = { select: { name: true, role: true, extraRoles: true, status: true, staffAccess: STAFF_ACCESS } } satisfies Prisma.UserDefaultArgs;
/** An invitation gives a role only while its sender could give it. */
export const senderMayGive = ({ role, invitedBy }: { role: Role; invitedBy: Prisma.UserGetPayload<typeof SENDER> }) => invitedBy.status === "ACTIVE" && mayGiveRole({ roles: rolesOf(invitedBy), ...storedAccess(invitedBy.staffAccess) }, role);

/** Where someone is a fellow now. A cohort that's over doesn't count. */
export const fellowPlaces = (now: Date) => ({ where: { role: "FELLOW", cohort: goingOn(now) }, select: { track: true } }) satisfies Prisma.User$cohortMembershipsArgs;
/** May move a fellow from one track to another, or null for none: it takes the staff of each track that's left or joined. */
export const mayMoveTrack = (who: Who, from: TrackName | null, to: TrackName | null) => from !== to && [from, to].every((track) => track === null || can(who, fellowsOf(track)));

const ofPerson = (now: Date) => ({ role: true, extraRoles: true, cohortMemberships: fellowPlaces(now) }) satisfies Prisma.UserSelect;

/** The tracks someone is a fellow in now. */
export const tracksIn = (memberships: readonly { track: TrackName | null }[]): TrackName[] => [...new Set(memberships.flatMap(({ track }) => track ?? []))];

/** Why this person may not change the badges of that fellow, or null. An account that isn't there is for the caller to answer. */
export async function badgeRefusal(db: Reads, who: Who, userId: string, now = new Date()): Promise<string | null> {
  const person = await db.user.findUnique({ where: { id: userId }, select: ofPerson(now) });
  return !person || canLookAfter(who, tracksIn(person.cohortMemberships)) ? null : OTHER_TRACK;
}

/** Why someone may not handle the keys of a person with these roles, or null. */
export function mayHandleKeys(who: Who, roles: readonly Role[], fellowPlaces: readonly { track: TrackName | null }[]): string | null {
  const fellow = roles.includes("FELLOW");
  if (fellow && !canLookAfter(who, tracksIn(fellowPlaces))) return OTHER_TRACK;
  // Staff, and TAs and instructors who aren't fellows.
  return (roles.includes("STAFF") || !fellow) && !can(who, "keys.staff") ? NOT_THEIRS : null;
}

/** Why this person may not make, stop or change a key of that account, or null. A key of nobody (null) is for whoever has keys.staff. */
export async function keyRefusal(db: Reads, who: Who, userId: string | null, now = new Date()): Promise<string | null> {
  const person = userId === null ? null : await db.user.findUnique({ where: { id: userId }, select: ofPerson(now) });
  if (!person) return can(who, "keys.staff") ? null : NOT_THEIRS;
  return mayHandleKeys(who, rolesOf(person), person.cohortMemberships);
}

/** The same, for a key by the router's id. */
export async function routerKeyRefusal(db: Reads, who: Who, routerId: string): Promise<string | null> {
  const key = await db.routerKey.findUnique({ where: { routerId }, select: { userId: true, team: { select: { track: true } } } });
  // A team's key is for the staff of its track, also when its person isn't a fellow anymore.
  if (key?.team && can(who, fellowsOf(key.team.track))) return null;
  return keyRefusal(db, who, key?.userId ?? null);
}

/** The same, for whoever gets a key. The person who has it already isn't a change. */
export async function newHolderRefusal(db: Reads, who: Who, { routerId, userId }: { routerId: string; userId: string | null }): Promise<string | null> {
  const key = await db.routerKey.findUnique({ where: { routerId }, select: { userId: true } });
  return userId !== null && key?.userId === userId ? null : keyRefusal(db, who, userId);
}

/** The accounts among these whose use of the models this person may see: everyone's for an Admin, and otherwise of the ones whose keys they handle. */
export async function useSeenOf(db: Reads, who: Who, userIds: readonly string[], now: Date): Promise<Set<string>> {
  if (can(who, "use.everyone")) return new Set(userIds);
  const people = await db.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, ...ofPerson(now) } });
  return new Set(people.filter((person) => mayHandleKeys(who, rolesOf(person), person.cohortMemberships) === null).map(({ id }) => id));
}
