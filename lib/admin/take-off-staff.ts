// Taking someone off staff. It's the only way to do that, because the Staff role isn't all they have: also
// their staff roles, the sections they look after, their router keys, model backends and open invitations.
//
// The page asks twice, like a CSV upload. The first time nothing is saved, and the answer says what goes, with a
// fingerprint of that (`seen`). The second time the page sends it along, and nothing is saved if it's different now.
// Server only.

import { createHash } from "node:crypto";
import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import type { SectionRole } from "../../generated/prisma/enums";
import type { CodeUse } from "../ai/code-use";
import type { Router } from "../ai/create-router-key";
import { stopFailovers, stopFailoversOf } from "../ai/staff-failover";
import { AFTER_STAFF } from "../ai/end-staff-models";
import { takeThen } from "../ai/model-grants";
import { MODELS } from "../ai/models";
import { endOwners } from "../ai/owner-rows";
import { forGitHubAccount, gitHubIdsOf, type Db, type Tx } from "../auth/store";
import { statusWhere } from "../invitations/status";
import { STAFF_ACCESS, storedAccess, type StaffAccess } from "../permissions";
import { teachesOrHelps } from "../cohorts/dropped";
import { rolesOf, type Role } from "../roles";
import { storedTeaching, TEACHING, TEACHING_ROLES } from "../teaching";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { endStaffAccess, keysOf, NOT_STOPPED, revokeInvitations, stillOn, stopped, turnKeysOff, type Stopped } from "./leaving";
import { roleChangeProblem, roleChangeSchema, sameRoles } from "./role-change";
import { loadWho, lockFor, otherAdmins, writeRoles } from "./roles";
import { changeRefusal } from "./scope";
import { LAST_ADMIN } from "./staff-access";
import { writeAudits } from "./write-audit";
import { auditNoteSchema } from "./audit-note";

export const takeOffStaffSchema = roleChangeSchema.pick({ userId: true, from: true, to: true }).extend({ /** Null to only ask what goes. */ seen: z.string().max(64).nullable(), note: auditNoteSchema }).strict();

/** What someone loses with the Staff role. */
export type StaffLeaves = {
  access: StaffAccess;
  /** Where they're a TA or an instructor. */
  sections: { name: string; cohort: string; role: SectionRole }[];
  keys: number;
  /** How many model backends they own. */
  accounts: number;
  /** What stays, because they're still an instructor or a TA. */
  stays: { sections: string[]; keys: number };
  /** The open invitations they sent. */
  invitations: { who: string; role: Role }[];
};
export type TakeOffResult = { ok: true; saved: boolean; leaves: StaffLeaves; seen: string } | Stopped;

const STILL = "They're still on staff.";
/** Taking away staff roles doesn't ask the router, so an Admin can always do that. */
const CANT_WAIT = "If it can't wait, take away their staff roles first.";
const refused = (status: Stopped["status"], message: string): Stopped => ({ ok: false, status, message });

type Asked = { actorId: string; userId: string; from: Role[]; to: Role[] };

/** Every place as a TA or an instructor, also one that was given to their GitHub account and isn't connected yet. */
const looksAfterAny = async (db: Db | Tx, userId: string, githubLogin: string | null) =>
  ({ role: { in: [...TEACHING_ROLES] }, OR: [{ userId }, ...forGitHubAccount({ githubLogin, githubIds: await gitHubIdsOf(db, userId) }).map((match) => ({ ...match, userId: null }))] }) satisfies Prisma.SectionMemberWhereInput;

/** Everything that goes, or why it can't be done. */
async function look(db: Db | Tx, { actorId, userId, from, to }: Asked, now: Date): Promise<{ ok: true; leaves: StaffLeaves; /** They still teach, so they can have keys afterwards too. */ keepsKeys: boolean; seen: string; githubLogin: string | null } | Stopped> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      status: true,
      githubLogin: true,
      role: true,
      extraRoles: true,
      staffAccess: STAFF_ACCESS,
      teachingTracks: TEACHING,
      invitationsSent: { where: statusWhere("pending", now), orderBy: { createdAt: "asc" }, select: { email: true, githubLogin: true, role: true } },
      _count: { select: { routerKeys: true, ownsBackends: true } },
    },
  });
  if (!user) return refused(404, "There's no such account.");
  if (user.status === "CLOSED") return refused(409, "This account is closed, so its roles stay as they are.");
  const roles = rolesOf(user);
  if (!sameRoles(roles, from)) return refused(409, "Their roles changed since you opened this page. It shows the latest now, so look again.");
  if (!roles.includes("STAFF") || to.includes("STAFF")) return refused(409, "This is only for taking someone off staff.");
  const who = await loadWho(db, actorId);
  const refusal = who ? changeRefusal(who, { from: roles, to, guarded: true }) : "Only CTP staff can do this.";
  if (refusal) return refused(403, refusal);
  const problem = roleChangeProblem({ from: roles, to, isSelf: actorId === userId });
  if (problem) return refused(409, problem);
  const access = storedAccess(user.staffAccess);
  if (access.staffRoles.includes("ADMIN") && user.status === "ACTIVE" && (await otherAdmins(db, userId)) === 0) return refused(409, LAST_ADMIN);
  const sections = await db.sectionMember.findMany({ where: await looksAfterAny(db, userId, user.githubLogin), orderBy: [{ section: { cohort: { startsOn: { sort: "desc", nulls: "last" } } } }, { section: { semester: { term: "desc" } } }, { section: { name: "asc" } }], select: { role: true, section: { select: { name: true, track: true, semester: { select: SEMESTER_NAME } } } } });
  const teaching = storedTeaching(to, user.teachingTracks);
  const kept = ({ role, section }: (typeof sections)[number]) => role !== "FELLOW" && teaching[role].includes(section.track);
  // The same as for anyone else: a key takes a section now.
  const keepsKeys = (await db.user.count({ where: { id: userId, AND: [teachesOrHelps(now)] } })) > 0;
  const leaves: StaffLeaves = {
    access,
    sections: sections.filter((place) => !kept(place)).map(({ role, section }) => ({ role, name: section.name, cohort: semesterName(section.semester) })),
    keys: keepsKeys ? 0 : user._count.routerKeys,
    stays: { sections: sections.filter(kept).map(({ section }) => `${section.name}, ${semesterName(section.semester)}`), keys: keepsKeys ? user._count.routerKeys : 0 },
    accounts: user._count.ownsBackends,
    invitations: user.invitationsSent.map(({ email, githubLogin, role }) => ({ who: email ?? `@${githubLogin}`, role })),
  };
  return { ok: true, leaves, keepsKeys, githubLogin: user.githubLogin, seen: createHash("sha256").update(JSON.stringify({ leaves, to })).digest("hex") };
}

/** `router` turns keys off. `scopes` takes models off a key, for someone who keeps theirs because they still teach. `readUse` has to ask the router now. */
export type TakeOffRouters = { router: Router | null; scopes: Router | null; /** For the backends they own. */ backends: Router | null; readUse: () => Promise<CodeUse>; now: Date };

export async function takeOffStaff(db: Db, { router, scopes, backends, readUse, now }: TakeOffRouters, { seen, note, ...asked }: Asked & { seen: string | null; note?: string }, fetcher: typeof fetch = fetch): Promise<TakeOffResult> {
  const { actorId, userId, from, to } = asked;
  const first = await look(db, asked, now);
  if (!first.ok || seen === null) return first.ok ? { ok: true, saved: false, leaves: first.leaves, seen: first.seen } : first;
  const CHANGED = "Something changed since you looked. Open this again.";
  if (first.seen !== seen) return refused(409, CHANGED);

  // Also without a key: someone else on staff can be making their first one right now.
  const staysOn = first.keepsKeys;
  const keys = staysOn ? { ok: true as const, off: [] } : await turnKeysOff(db, router, { actorId, userId, still: STILL }, fetcher);
  if (!keys.ok) return keys;
  if (!(await stopFailoversOf(db, backends, { actorId, userId }, fetcher))) return stopped(502, NOT_STOPPED, STILL, keys.off);

  let had: string[] = [];
  const checked = async (result: TakeOffResult): Promise<TakeOffResult> => (!result.ok || !result.saved || (await stopFailovers(db, backends, { actorId, backends: had }, fetcher)) ? result : stillOn("They're off staff."));

  /** With `still` their keys lost some models before this, and it says whether that still holds. */
  const save = (still?: (tx: Tx) => Promise<string | null>) => db.$transaction(
    async (tx): Promise<TakeOffResult> => {
      // Before the locks on staff access and the accounts, as when an account is removed. So no key is linked meanwhile.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
      await lockFor(tx, ["staff.manage"], actorId, [userId]);
      const not = still ? await still(tx) : null;
      if (not) return refused(409, `${not} ${STILL}`);
      const last = await look(tx, asked, now);
      if (!last.ok) return stopped(last.status, last.message, STILL, keys.off);
      if (last.seen !== seen || last.keepsKeys !== staysOn || (!staysOn && (await keysOf(tx, userId)).some((routerId) => !keys.off.includes(routerId)))) return stopped(409, CHANGED, STILL, keys.off);

      await endStaffAccess(tx, actorId, userId);
      const teaching = storedTeaching(to, await tx.teachingTracks.findUnique({ where: { userId } }));
      const all = await tx.sectionMember.findMany({ where: await looksAfterAny(tx, userId, last.githubLogin), select: { id: true, sectionId: true, role: true, section: { select: { track: true } } } });
      const places = all.filter(({ role, section }) => role === "FELLOW" || !teaching[role].includes(section.track));
      await tx.sectionMember.deleteMany({ where: { id: { in: places.map(({ id }) => id) } } });
      await writeAudits(tx, places.map(({ sectionId, role }) => ({ actorId, action: "section.member_removed", targetType: "user", targetId: userId, metadata: { sectionId, role } })));
      had = await endOwners(tx, actorId, { userId: { in: [userId] }, kind: "STAFF" });
      await revokeInvitations(tx, actorId, { invitedById: userId }, now);
      await writeRoles(tx, { actorId, source: "admin", note, changes: [{ userId, from, to }] });
      return { ok: true, saved: true, leaves: last.leaves, seen };
    },
    { timeout: 20_000 },
  );
  if (!staysOn) return checked(await save());
  // Staff have every model, so a key they keep could go on with more than they may use afterwards.
  const take = MODELS.filter((name) => !AFTER_STAFF.includes(name));
  const refusal = async () => {
    const again = await look(db, asked, now);
    return !again.ok ? again.message : again.seen !== seen ? CHANGED : null;
  };
  const result = await takeThen(db, { router: scopes, readUse }, { actorId, owner: { userId }, take, note, now, refusal }, save, fetcher);
  if (!result.ok) return result.refused ? refused(409, result.message) : refused(503, `${result.message} ${STILL} ${CANT_WAIT}`);
  return result.saved.ok || result.done === 0 ? checked(result.saved) : { ...result.saved, message: `${result.saved.message} Their keys lost some models already.` };
}
