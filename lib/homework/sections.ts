// Sections, their class dates and who is in them. The real ones come from a
// file on an instructor's own computer (scripts/homework/sections.ts), because
// this repo is public. The seed uses the same function with fake people.

import { z } from "zod";

import type { Db } from "../auth/store";
import { gitHubProblem, type FindGitHubAccount, type GitHubAccount } from "../auth/github-account";
import { LONG_WRITE } from "./long-write";

const slug = z.string().regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and dashes.");

export const sectionsSchema = z
  .object({
    cohort: slug,
    sections: z
      .array(
        z.object({
          name: z.string().min(1).max(120),
          slug,
          classes: z.array(z.object({ week: z.number().int().min(1).max(20), startsAt: z.iso.datetime({ offset: true, error: "Write the time with its offset, like 2027-01-29T15:00:00-05:00." }) })).min(1),
          members: z.array(z.object({ github: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/), role: z.enum(["FELLOW", "TA", "INSTRUCTOR"]), /** Also gets the small tasks. */ interviewPrep: z.boolean().optional() })),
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

export type SectionsInput = z.infer<typeof sectionsSchema>;

/**
 * Makes the sections in the file match the file. A person who is no longer in
 * it loses their place in the section, and their submissions stay.
 *
 * With `mayRemove`, only those GitHub logins can lose their place, and anybody
 * else who is in a section stays as they are. The seed uses it for its made-up people.
 *
 * Whoever had their account removed stays out, also when they are in the file. `leftOut` has their logins.
 *
 * With `findGitHub`, each login is looked up once, and the place stays with that GitHub account from then on.
 * `lookedUp` has the new ones, so an instructor can see that they're the right people. Without it, as for
 * made-up people, a place goes by the login.
 */
export async function saveSections(
  db: Db,
  input: SectionsInput,
  { mayRemove, findGitHub }: { mayRemove?: readonly string[]; findGitHub?: FindGitHubAccount } = {},
): Promise<{ ok: true; leftOut: string[]; lookedUp: GitHubAccount[] } | { ok: false; message: string }> {
  const cohort = await db.cohort.findUnique({ where: { slug: input.cohort }, select: { id: true } });
  if (!cohort) return { ok: false, message: `There's no cohort called ${input.cohort}.` };
  const fellows = input.sections.flatMap(({ members }) => members.filter(({ role }) => role === "FELLOW").map(({ github }) => github));
  const logins = [...new Set(input.sections.flatMap(({ members }) => members.map(({ github }) => github)))];
  const known = await db.sectionMember.findMany({
    where: { githubLogin: { in: logins }, section: { cohortId: cohort.id } },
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
    where: { OR: [{ githubLogin: { in: fellows } }, { githubId: { in: fellows.flatMap((login) => githubIds.get(login) ?? []) } }], role: "FELLOW", section: { cohortId: cohort.id, slug: { notIn: input.sections.map(({ slug: name }) => name) } } },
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
  await db.$transaction(async (tx) => {
    for (const { name, slug: sectionSlug, classes, members: inFile } of input.sections) {
      const members = inFile.filter(({ github }) => !leftOut.includes(github));
      const section = await tx.section.upsert({
        where: { cohortId_slug: { cohortId: cohort.id, slug: sectionSlug } },
        update: { name },
        create: { cohortId: cohort.id, slug: sectionSlug, name },
      });
      await tx.classSession.deleteMany({ where: { sectionId: section.id, week: { notIn: classes.map(({ week }) => week) } } });
      for (const { week, startsAt } of classes) {
        await tx.classSession.upsert({ where: { sectionId_week: { sectionId: section.id, week } }, update: { startsAt }, create: { sectionId: section.id, week, startsAt } });
      }
      await tx.sectionMember.deleteMany({ where: { sectionId: section.id, githubLogin: { notIn: members.map(({ github }) => github), ...(mayRemove && { in: [...mayRemove] }) } } });
      for (const { github: githubLogin, role, interviewPrep } of members) {
        const values = { role, interviewPrep: interviewPrep ?? false, userId: userOf(githubLogin)?.id, githubId: githubIds.get(githubLogin) };
        await tx.sectionMember.upsert({ where: { sectionId_githubLogin: { sectionId: section.id, githubLogin } }, update: values, create: { sectionId: section.id, githubLogin, ...values } });
      }
    }
  }, LONG_WRITE);
  return { ok: true, leftOut, lookedUp };
}
