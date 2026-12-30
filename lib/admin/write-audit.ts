// The only place that writes to the audit log. It saves with each entry what it's about, so the right people can
// read it (audit-scopes.ts). A test fails for code that writes one in another way.

import type { Prisma } from "../../generated/prisma/client";
import type { Db, Tx } from "../auth/store";
import { forTracks, keyIn, scopesOf, type Behind } from "./audit-scopes";
import { fieldsOf, textIn } from "./audit-words";
import type { TrackName } from "../permissions";
import { trackGroups, type PlaceTracks } from "../semesters";
import { fellowPlaces } from "./scope";

export type AuditWrite = { /** Null or nothing when a script or the platform did it. */ actorId?: string | null; action: string; targetType: string; targetId: string; metadata?: Prisma.InputJsonValue; /** Why, as they typed it. */ note?: string };
type Reads = Db | Tx;
/** Null for a place without a track. */
const tracksAt = (places: readonly PlaceTracks[], now: Date) => trackGroups(places, now).flatMap((group): readonly (TrackName | null)[] => (group.length > 0 ? group : [null]));

/** With `also` for what can't be found anymore when it's written, like the tracks of someone who just left them. */
export async function writeAudits(tx: Reads, entries: readonly AuditWrite[], also: readonly string[] = []): Promise<{ id: string }[]> {
  if (entries.length === 0) return [];
  const behind = await lookUp(tx, entries);
  return tx.auditLog.createManyAndReturn({ data: entries.map((entry) => ({ ...entry, scopes: [...new Set([...scopesOf(entry, behind), ...also])] })), select: { id: true } });
}

export async function writeAudit(tx: Reads, entry: AuditWrite, also?: readonly string[]): Promise<{ id: string }> {
  return (await writeAudits(tx, [entry], also))[0]!;
}

/** What entries about this fellow are about now. For an entry that's written after they left their cohorts. */
export async function fellowScopes(tx: Reads, userId: string): Promise<string[]> {
  const now = new Date();
  const user = await tx.user.findUnique({ where: { id: userId }, select: { cohortMemberships: fellowPlaces(now) } });
  return forTracks(tracksAt(user?.cohortMemberships ?? [], now));
}

async function lookUp(tx: Reads, entries: readonly AuditWrite[]): Promise<Behind> {
  const now = new Date();
  const targets = (type: string) => entries.filter(({ targetType }) => targetType === type).map(({ targetId }) => targetId);
  const keyIds = [...new Set(entries.flatMap((entry) => keyIn(entry) ?? []))];
  const invited = [...new Set(targets("invitation"))];
  const holders = keyIds.length > 0 ? await tx.routerKey.findMany({ where: { routerId: { in: keyIds } }, select: { routerId: true, userId: true, team: { select: { track: true } } } }) : [];
  const accounts = keyIds.length > 0 ? await tx.backendKey.findMany({ where: { routerId: { in: keyIds }, removedAt: null }, select: { routerId: true, backend: true } }) : [];
  const invitations = invited.length > 0 ? await tx.invitation.findMany({ where: { id: { in: invited } }, select: { id: true, cohortId: true, role: true } }) : [];
  const owners = targets("team");
  const teams = owners.length > 0 ? await tx.team.findMany({ where: { id: { in: owners } }, select: { id: true, track: true } }) : [];
  const people = [...new Set([...targets("user"), ...holders.flatMap(({ userId }) => userId ?? [])])];
  const fellows = people.length > 0 ? await tx.user.findMany({ where: { id: { in: people } }, select: { id: true, cohortMemberships: fellowPlaces(now) } }) : [];
  const homework = [...new Set(entries.flatMap(({ targetId, metadata }) => [targetId, ...["itemId", "sectionId"].flatMap((name) => textIn(fieldsOf(metadata), name) ?? [])]))];
  const inHomework = entries.some(({ action }) => /^(homework|section|excuse|attendance|project|share_flag)\./.test(action));
  const taught = inHomework ? [...(await tx.section.findMany({ where: { id: { in: homework } }, select: { id: true, track: true } })), ...(await tx.homeworkItem.findMany({ where: { id: { in: homework } }, select: { id: true, track: true } }))] : [];
  return {
    taught: new Map(taught.map(({ id, track }) => [id, track])),
    fellows: new Map(fellows.map(({ id, cohortMemberships }) => [id, tracksAt(cohortMemberships, now)])),
    keys: new Map(keyIds.map((id) => [id, { userId: holders.find(({ routerId }) => routerId === id)?.userId ?? null, team: holders.find(({ routerId }) => routerId === id)?.team?.track ?? null, accounts: accounts.filter(({ routerId }) => routerId === id).map(({ backend }) => backend) }])),
    teams: new Map(teams.map(({ id, track }) => [id, track])),
    invitations: new Map(invitations.map(({ id, cohortId, role }) => [id, { cohortId, fellow: role === "FELLOW" }])),
  };
}
