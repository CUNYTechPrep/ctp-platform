// Sections, their class dates and who is in them. The real ones come from a
// file on an instructor's own computer (scripts/homework/sections.ts), because
// this repo is public. The seed uses the same function with fake people.

import { z } from "zod";

import type { SectionRole } from "../../generated/prisma/enums";
import type { Db } from "../auth/store";
import { gitHubProblem, type FindGitHubAccount, type GitHubAccount } from "../auth/github-account";
import { trackFromSlug, type TrackName } from "../permissions";
import { rolesOf } from "../roles";
import { storedTeaching, TEACHING, type TeachingRole } from "../teaching";
import { lockCohort, LONG_WRITE } from "./long-write";
import { keepOut } from "./out";
import { writeAudits, type AuditWrite } from "../admin/write-audit";

const slug = z.string().regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and dashes.");

const sectionsFile = z
  .object({
    /** The address of a semester, like "c13-fall". Its homework folder has the same name. */
    semester: slug,
    sections: z
      .array(
        z.object({
          name: z.string().min(1).max(120),
          slug,
          track: z.enum(["web-dev", "data-science"]).default("web-dev"),
          classes: z.array(z.object({ week: z.number().int().min(1).max(20), startsAt: z.iso.datetime({ offset: true, error: "Write the time with its offset, like 2027-01-29T15:00:00-05:00." }), /** Remote without it. A TA can change it on the page of the class. */ inPerson: z.boolean().optional() })).min(1),
          members: z.array(z.object({ github: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/), role: z.enum(["FELLOW", "TA", "INSTRUCTOR"]), /** Read and kept, and nothing goes by it. Who has to do an Interview Prep Task goes by their team (required.ts). */ interviewPrep: z.boolean().optional() })),
        }),
      )
      .min(1),
  })
  .superRefine(({ sections }, ctx) => {
    const fellowIn = new Map<string, string>();
    for (const [index, { slug: name }] of sections.entries()) if (sections.findIndex((other) => other.slug === name) !== index) ctx.addIssue({ code: "custom", message: `${name} is there twice.` });
    for (const section of sections) {
      const problem = (message: string) => ctx.addIssue({ code: "custom", message: `${section.slug}: ${message}` });
      const classes = [...section.classes].sort((a, b) => a.week - b.week);
      classes.forEach((date, index) => {
        const next = classes[index + 1];
        if (next && next.week === date.week) problem(`week ${date.week} is there twice.`);
        else if (next && Date.parse(next.startsAt) <= Date.parse(date.startsAt)) problem(`week ${next.week} isn't after week ${date.week}.`);
      });
      const seen = new Set<string>();
      for (const { github, role, interviewPrep } of section.members) {
        if (seen.has(github)) problem(`${github} is there twice.`);
        seen.add(github);
        if (role !== "FELLOW" && interviewPrep) problem(`${github} isn't a fellow, so interviewPrep doesn't fit.`);
        if (role !== "FELLOW") continue;
        const other = fellowIn.get(github);
        if (other && other !== section.slug) problem(`${github} is already a fellow in ${other}.`);
        fellowIn.set(github, section.slug);
      }
    }
  });

/** Older files call the semester `cohort`. */
export const sectionsSchema = z.preprocess((file) => {
  if (typeof file !== "object" || file === null || !("cohort" in file) || "semester" in file) return file;
  const { cohort: semester, ...rest } = file;
  return { semester, ...rest };
}, sectionsFile);
export type SectionsInput = z.infer<typeof sectionsSchema>;

type SavedSection = { name: string; classSessions: { week: number; startsAt: Date }[]; members: { githubLogin: string; userId: string | null; role: SectionRole; interviewPrep: boolean }[] };

/** The audit rows for one section. Someone without an account yet is known by their GitHub login only. */
function sectionChanges(sectionId: string, before: SavedSection | null, after: SavedSection): AuditWrite[] {
  const about = { actorId: null, targetType: "section", targetId: sectionId };
  const whose = ({ userId, githubLogin }: SavedSection["members"][number]) => (userId ? { actorId: null, targetType: "user", targetId: userId } : { actorId: null, targetType: "github_login", targetId: githubLogin });
  const was = new Map(before?.members.map((member) => [member.githubLogin, member]));
  const still = new Set(after.members.map(({ githubLogin }) => githubLogin));
  const at = (section: SavedSection | null) => new Map(section?.classSessions.map(({ week, startsAt }) => [week, startsAt.getTime()]));
  const [oldDates, newDates] = [at(before), at(after)];
  const weeks = [...new Set([...oldDates.keys(), ...newDates.keys()])].filter((week) => oldDates.get(week) !== newDates.get(week)).sort((a, b) => a - b);
  const renamed = before !== null && before.name !== after.name;
  return [
    ...(before ? [] : [{ ...about, action: "section.added" }]),
    ...(renamed || (before && weeks.length > 0) ? [{ ...about, action: "section.changed", metadata: { ...(renamed ? { from: before.name, to: after.name } : {}), ...(weeks.length > 0 ? { weeks } : {}) } }] : []),
    ...after.members.flatMap((member): AuditWrite[] => {
      const old = was.get(member.githubLogin);
      const { role, interviewPrep } = member;
      if (!old) return [{ ...whose(member), action: "section.member_added", metadata: { sectionId, role, interviewPrep } }];
      if (old.role === role && old.interviewPrep === interviewPrep) return [];
      return [{ ...whose(member), action: "section.member_changed", metadata: { sectionId, from: old.role, to: role, ...(old.interviewPrep === interviewPrep ? {} : { interviewPrep }) } }];
    }),
    ...(before?.members ?? []).filter(({ githubLogin }) => !still.has(githubLogin)).map((member) => ({ ...whose(member), action: "section.member_removed", metadata: { sectionId, role: member.role } })),
  ];
}

/**
 * Makes the sections in the file match the file. A person who is no longer in
 * it loses their place in the section, and their submissions stay.
 *
 * With `mayRemove`, only those GitHub logins can lose their place, and anybody
 * else who is in a section stays as they are. The seed uses it for its made-up people.
 *
 * What changed goes to the audit log, with nobody as the one who did it: the
 * script doesn't know who runs it. A file that changes nothing writes nothing.
 *
 * Whoever had their account removed stays out, also when they are in the file. `leftOut` has their logins.
 *
 * A fellow who was dropped from the cohort keeps the place they had, which only lets them read their old work. They
 * don't get another one, and `dropped` has the logins of the ones who are in the file.
 *
 * An instructor or a TA in the file gets the place, and it counts once staff gave them that role in the section's
 * track. `withoutRole` has the ones who don't have it yet.
 *
 * With `findGitHub`, each login is looked up once, and the place stays with that GitHub account from then on.
 * `lookedUp` has the new ones, so an instructor can see that they're the right people. Without it, as for
 * made-up people, a place goes by the login.
 */
export async function saveSections(
  db: Db,
  input: SectionsInput,
  { mayRemove, findGitHub, now = new Date() }: { mayRemove?: readonly string[]; findGitHub?: FindGitHubAccount; now?: Date } = {},
): Promise<{ ok: true; leftOut: string[]; dropped: string[]; lookedUp: GitHubAccount[]; withoutRole: { login: string; role: TeachingRole; track: TrackName }[] } | { ok: false; message: string }> {
  const semester = await db.semester.findUnique({ where: { slug: input.semester }, select: { id: true, cohortId: true } });
  if (!semester) return { ok: false, message: `There's no semester called ${input.semester}.` };
  // Its homework, and who reads its fellows' work, go by the track.
  const saved = await db.section.findMany({ where: { semesterId: semester.id }, select: { slug: true, track: true } });
  const moved = input.sections.find(({ slug: name, track }) => saved.some((each) => each.slug === name && each.track !== trackFromSlug(track)));
  if (moved) return { ok: false, message: `${moved.slug} has another track already, and a section keeps its track. Give this one another slug.` };
  const fellows = input.sections.flatMap(({ members }) => members.filter(({ role }) => role === "FELLOW").map(({ github }) => github));
  const logins = [...new Set(input.sections.flatMap(({ members }) => members.map(({ github }) => github)))];
  const known = await db.sectionMember.findMany({
    where: { githubLogin: { in: logins }, section: { semesterId: semester.id } },
    select: { githubLogin: true, githubId: true, user: { select: { accounts: { where: { providerId: "github" }, select: { accountId: true } } } } },
  });
  // Whoever is connected already has shown which GitHub account is theirs.
  const githubIds = new Map(known.flatMap(({ githubLogin, githubId, user }) => {
    const number = githubId ?? user?.accounts[0]?.accountId;
    return number ? [[githubLogin, number] as const] : [];
  }));
  const lookedUp: GitHubAccount[] = [];
  if (findGitHub) {
    for (const login of logins.filter((each) => !githubIds.has(each))) {
      const found = await findGitHub(login);
      if (!found.ok) return { ok: false, message: gitHubProblem(login, found.reason) };
      githubIds.set(login, found.account.id);
      lookedUp.push({ ...found.account, login });
    }
  }
  const twice = logins.find((login, index) => githubIds.has(login) && logins.findIndex((other) => githubIds.get(other) === githubIds.get(login)) !== index);
  if (twice) return { ok: false, message: `${logins.find((other) => githubIds.get(other) === githubIds.get(twice))} and ${twice} are the same GitHub account. Keep the login it has now.` };
  const elsewhere = await db.sectionMember.findFirst({
    where: { OR: [{ githubLogin: { in: fellows } }, { githubId: { in: fellows.flatMap((login) => githubIds.get(login) ?? []) } }], role: "FELLOW", section: { semesterId: semester.id, slug: { notIn: input.sections.map(({ slug: name }) => name) } } },
    select: { githubLogin: true, section: { select: { slug: true } } },
  });
  if (elsewhere) return { ok: false, message: `${elsewhere.githubLogin} is already a fellow in ${elsewhere.section.slug}. Put that section in the file too.` };
  // Whoever has signed in already is connected now. The rest are when they first open the homework.
  const theirAccounts = { providerId: "github", accountId: { in: [...githubIds.values()] } };
  const users = await db.user.findMany({
    where: { OR: [{ githubLogin: { in: logins } }, { accounts: { some: theirAccounts } }] },
    select: { id: true, githubLogin: true, status: true, accounts: { where: theirAccounts, select: { accountId: true } } },
  });
  const userOf = (login: string) => {
    const githubId = githubIds.get(login);
    return users.find(({ githubLogin, accounts }) => (githubId ? accounts.some(({ accountId }) => accountId === githubId) : githubLogin === login));
  };
  const leftOut = logins.filter((login) => userOf(login)?.status === "CLOSED");
  const droppedIds = (await db.cohortMembership.findMany({ where: { cohortId: semester.cohortId, droppedAt: { not: null } }, select: { userId: true } })).map(({ userId }) => userId);
  const isDropped = ({ github, role }: { github: string; role: SectionRole }) => role === "FELLOW" && droppedIds.includes(userOf(github)?.id ?? "");
  const teachers = await db.user.findMany({ where: { id: { in: users.map(({ id }) => id) } }, select: { id: true, role: true, extraRoles: true, teachingTracks: TEACHING } });
  const lacks = ({ github, role }: { github: string; role: SectionRole }, track: TrackName) => {
    const user = teachers.find(({ id }) => id === userOf(github)?.id);
    return role !== "FELLOW" && !(user && storedTeaching(rolesOf(user), user.teachingTracks)[role].includes(track));
  };
  const withoutRole = input.sections.flatMap(({ track, members }) => members.filter((member) => !leftOut.includes(member.github) && lacks(member, trackFromSlug(track)!)).map(({ github, role }) => ({ login: github, role: role as TeachingRole, track: trackFromSlug(track)! })));
  const dropped = input.sections.flatMap(({ members }) => members.filter(isDropped).map(({ github }) => github));
  await db.$transaction(async (tx) => {
    // The dates say what homework is out, so an import or someone who publishes waits.
    await lockCohort(tx, semester.cohortId);
    const changes: AuditWrite[] = [];
    for (const { name, slug: sectionSlug, track: trackSlug, classes, members: inFile } of input.sections) {
      const members = inFile.filter((member) => !leftOut.includes(member.github) && !isDropped(member));
      // A mark that someone saves right now goes first, so its class doesn't look like one without marks.
      await tx.$queryRaw`SELECT c.id FROM class_sessions c JOIN sections s ON s.id = c."sectionId" WHERE s."semesterId" = ${semester.id} AND s.slug = ${sectionSlug} ORDER BY c.id FOR UPDATE OF c`;
      const before = await tx.section.findUnique({ where: { semesterId_slug: { semesterId: semester.id, slug: sectionSlug } }, select: { name: true, classSessions: { select: { week: true, startsAt: true, _count: { select: { marks: true } } } }, members: { select: { githubLogin: true, userId: true, role: true, interviewPrep: true } } } });
      const section = await tx.section.upsert({
        where: { semesterId_slug: { semesterId: semester.id, slug: sectionSlug } },
        update: { name },
        create: { cohortId: semester.cohortId, semesterId: semester.id, slug: sectionSlug, name, track: trackFromSlug(trackSlug)! },
      });
      // Homework that went out with a class stays out when that class gets another date.
      if (before) await keepOut(tx, { semesterId: semester.id, track: trackFromSlug(trackSlug)!, sectionId: section.id }, now);
      // A class that has marks stays, also when the file leaves it out.
      await tx.classSession.deleteMany({ where: { sectionId: section.id, week: { notIn: classes.map(({ week }) => week) }, marks: { none: {} } } });
      const kept = (before?.classSessions ?? []).filter(({ week, _count }) => _count.marks > 0 && !classes.some((one) => one.week === week));
      for (const { week, startsAt, inPerson } of classes) {
        const where = { sectionId_week: { sectionId: section.id, week } };
        await tx.classSession.upsert({ where, update: { startsAt }, create: { sectionId: section.id, week, startsAt, inPerson: inPerson ?? false } });
        // Once a class has marks, whether it was in person is up to whoever marks it.
        if (inPerson !== undefined) await tx.classSession.updateMany({ where: { sectionId: section.id, week, marks: { none: {} } }, data: { inPerson } });
      }
      await tx.sectionMember.deleteMany({ where: { sectionId: section.id, OR: [{ role: { not: "FELLOW" } }, { userId: null }, { userId: { notIn: droppedIds } }], githubLogin: { notIn: members.map(({ github }) => github), ...(mayRemove && { in: [...mayRemove] }) } } });
      for (const { github: githubLogin, role, interviewPrep } of members) {
        const values = { role, interviewPrep: interviewPrep ?? false, userId: userOf(githubLogin)?.id, githubId: githubIds.get(githubLogin) };
        await tx.sectionMember.upsert({ where: { sectionId_githubLogin: { sectionId: section.id, githubLogin } }, update: values, create: { sectionId: section.id, githubLogin, ...values } });
      }
      const after = await tx.sectionMember.findMany({ where: { sectionId: section.id }, select: { githubLogin: true, userId: true, role: true, interviewPrep: true } });
      changes.push(...sectionChanges(section.id, before, { name, classSessions: [...kept, ...classes.map(({ week, startsAt }) => ({ week, startsAt: new Date(startsAt) }))], members: after }));
    }
    if (changes.length > 0) await writeAudits(tx, changes);
  }, LONG_WRITE);
  return { ok: true, leftOut, dropped, lookedUp, withoutRole };
}
