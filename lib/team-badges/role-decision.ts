// Deciding about the badge for a role in one sprint: whoever decides gives it, or says that this sprint doesn't. The platform only counted
// (role-badges.ts). Giving one that wasn't met needs a few words about why. Server only.

import { z } from "zod";

import { auditNoteSchema, NOTE_NEEDED, saysWhy } from "../admin/audit-note";
import { managesTeams, type Manager } from "../admin/managers";
import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import { ROLE_BADGES } from "../badges/badges";
import { CHANGED_MEANWHILE, changeBadge, type ChangeResult } from "../badges/service";
import { loadRoleResults } from "./role-badges";

export const roleDecisionSchema = z.object({ userId: z.string().min(1).max(64), teamId: z.string().min(1).max(64), sprint: z.number().int().min(1).max(20), role: z.enum(ROLE_BADGES), give: z.boolean(), note: auditNoteSchema });
type Decision = z.infer<typeof roleDecisionSchema>;
type Result = ChangeResult | { ok: false; status: 422; message: string };

/** Whoever calls it has checked that this person's badges are theirs to change (badgeRefusal). */
export async function decideRoleBadge(db: Db, { actorId, manager, userId, teamId, sprint, role, give, note }: Decision & { actorId: string; manager: Manager }, now: Date): Promise<Result> {
  const [result] = await loadRoleResults(db, { userId, teamId, sprint, role }, now);
  if (!result || !managesTeams(manager, result)) return { ok: false, status: 404, message: "They didn't have this role in a sprint that's over." };
  if (result.given || (result.declined && !give)) return { ok: false, status: 409, message: CHANGED_MEANWHILE };
  const met = result.is === "met";
  if (give) {
    if (!saysWhy(note, !met)) return { ok: false, status: 422, message: NOTE_NEEDED };
    return changeBadge(db, { actorId, userId, change: { kind: role, give }, note, forRole: { teamId, team: result.team, sprint, met } });
  }
  return db.$transaction(async (tx): Promise<Result> => {
    const { count } = await tx.teamRole.updateMany({ where: { teamId, sprint, role, userId, earnedAt: null, declinedAt: null }, data: { declinedAt: now } });
    if (count === 0) return { ok: false, status: 409, message: CHANGED_MEANWHILE };
    await writeAudit(tx, { actorId, action: "badge.not_given", targetType: "user", targetId: userId, metadata: { badge: role, team: result.team, sprint }, note });
    return { ok: true };
  });
}
