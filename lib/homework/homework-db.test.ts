// Sections, access, import and publishing against the local Postgres. Fixtures
// carry a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import type { FindGitHubAccount } from "../auth/github-account";
import { canAnswerFor, canPublish, canReadSubmission, canReviewSection, loadHomeworkViewer, reviewSections, type HomeworkViewer } from "./access";
import { importProblems } from "./import";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { saveSections, sectionsSchema } from "./sections";
import { readStaffNotes } from "./staff-notes";
import { inSemester, twoSemesters, teaches } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the homework integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const COHORT = `homework-${RUN}`;
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;
const root = fileURLToPath(new URL("../../", import.meta.url));
const login = (name: string) => `hw-${name}-${RUN}`;

let cohortId = "";
let actorId = "";
let problems: ParsedProblem[] = [];

const sections = (tuesday: { github: string; role: "FELLOW" | "TA" | "INSTRUCTOR" }[]) =>
  sectionsSchema.parse({
    cohort: COHORT,
    sections: [
      { name: "Tuesday", slug: "tuesday", classes: [{ week: 1, startsAt: "2027-02-02T18:30:00-05:00" }, { week: 2, startsAt: "2027-02-09T18:30:00-05:00" }], members: tuesday },
      { name: "Friday", slug: "friday", classes: [{ week: 1, startsAt: "2027-01-29T15:00:00-05:00" }], members: [{ github: login("fri"), role: "FELLOW" }, { github: login("teacher"), role: "INSTRUCTOR" }] },
    ],
  });

/** What someone's account has, by their name here. */
const also = (name: string) => (name === "teacher" ? teaches("INSTRUCTOR") : name === "ta" ? teaches("TA") : {});
async function viewer(name: string): Promise<HomeworkViewer> {
  const user = await db.user.upsert({
    where: { email: `${login(name)}@ctp-test.example` },
    update: {},
    create: { name, role: "FELLOW", email: `${login(name)}@ctp-test.example`, emailVerified: true, githubLogin: login(name), ...also(name) },
  });
  return loadHomeworkViewer(db, user);
}

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  actorId = (await db.user.create({ data: { name: "Publisher", role: "FELLOW", email: `${login("publisher")}@ctp-test.example`, emailVerified: true } })).id;
  const folders = readProblemFolders(join(root, "examples/homework")).map(({ folder, files }) => ({ folder: folder.replace("spring-2027", COHORT), files }));
  const parsed = parseProblems(folders);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  problems = parsed.problems;
});

afterAll(async () => {
  const items = await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } });
  await db.auditLog.deleteMany({ where: { targetId: { in: items.map(({ id }) => id) } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

describe("sections and access", () => {
  it("connects people to the section they were added to, and gives nobody else anything", async () => {
    expect(await saveSections(db, sections([{ github: login("tue"), role: "FELLOW" }, { github: login("ta"), role: "TA" }]))).toMatchObject({ ok: true });
    const [tue, fri, ta, teacher, stranger] = await Promise.all(["tue", "fri", "ta", "teacher", "stranger"].map(viewer));
    const { semesterId } = inSemester(cohortId);
    const track = "WEB_DEV" as const;
    const tuesday = { id: tue!.places[0]!.sectionId, semesterId, track } as const;
    const friday = { id: fri!.places[0]!.sectionId, semesterId, track } as const;
    const work = { authorClosed: false, userId: tue!.userId, semesterId, track, sectionId: null, authorSections: [tuesday] };

    expect([tue, fri, ta, teacher, stranger].map((who) => canReadSubmission(who!, work))).toEqual([true, false, true, true, false]);
    // The author is in this section too, and the homework is from the other semester.
    expect(canReadSubmission(ta!, { ...work, semesterId: inSemester(cohortId, "FALL").semesterId })).toBe(false);
    // A TA reads the other sections of the track too, and answers only in their own.
    const inOther = { ...work, authorSections: [friday] };
    expect([ta, teacher, fri].map((who) => canReadSubmission(who!, inOther))).toEqual([true, true, false]);
    expect([ta, teacher, fri].map((who) => canAnswerFor(who!, inOther))).toEqual([false, true, false]);
    expect([ta, teacher].map((who) => canAnswerFor(who!, work))).toEqual([true, true]);
    // The other track is somebody else's.
    const otherTrack = { ...work, track: "DATA_SCIENCE" as const, authorSections: [{ ...tuesday, track: "DATA_SCIENCE" as const }] };
    expect([ta, teacher].map((who) => canReadSubmission(who!, otherTrack))).toEqual([false, false]);
    expect(canPublish(teacher!, { semesterId, track: "DATA_SCIENCE" })).toBe(false);
    // Homework for the other section only, by someone who moved to this one.
    expect([ta, teacher].map((who) => canAnswerFor(who!, { ...work, sectionId: friday.id }))).toEqual([false, true]);
    // Homework for this section only, by someone who moved to the other one, or left.
    for (const authorSections of [[friday], []]) expect([ta, teacher, fri].map((who) => canReadSubmission(who!, { ...work, sectionId: tuesday.id, authorSections }))).toEqual([true, true, false]);
    // Someone who isn't in a section anymore.
    expect([tue, ta, teacher].map((who) => canReadSubmission(who!, { ...work, authorSections: [] }))).toEqual([true, false, true]);
    expect([canReviewSection(ta!, tuesday), canReviewSection(ta!, friday)]).toEqual([true, false]);
    expect([canReviewSection(teacher!, tuesday), canReviewSection(teacher!, friday)]).toEqual([true, true]);
    const slugs = async (who: HomeworkViewer) => (await reviewSections(db, who)).map(({ slug }) => slug);
    expect(await Promise.all([tue, ta, teacher, stranger].map((who) => slugs(who!)))).toEqual([[], ["tuesday", "friday"], ["friday", "tuesday"], []]);
    expect([tue, ta, teacher, stranger].map((who) => canPublish(who!, { semesterId, track }))).toEqual([false, false, true, false]);
    expect(canPublish(teacher!, { semesterId: "another-cohort", track })).toBe(false);
    expect(stranger!.places).toEqual([]);
  });

  it("makes the section match the file, and keeps the accounts that are still in it", async () => {
    await saveSections(db, sections([{ github: login("tue"), role: "FELLOW" }, { github: login("new"), role: "TA" }]));
    const rows = await db.sectionMember.findMany({ where: { section: { cohortId, slug: "tuesday" } }, orderBy: { githubLogin: "asc" } });
    expect(rows.map(({ githubLogin, userId }) => [githubLogin, userId !== null])).toEqual([[login("new"), false], [login("tue"), true]]);
  });

  it("writes down who came, left or changed, and nothing for a file that changes nothing", async () => {
    const plan = sections([{ github: login("tue"), role: "FELLOW" }, { github: login("log"), role: "TA" }]);
    await saveSections(db, plan);
    const { id: sectionId, name } = await db.section.findFirstOrThrow({ where: { cohortId, slug: "tuesday" } });
    const { userId: tueId } = await viewer("tue");
    const added = { id: { notIn: (await db.auditLog.findMany({ select: { id: true } })).map(({ id }) => id) }, OR: [{ targetId: sectionId }, { metadata: { path: ["sectionId"], equals: sectionId } }] };
    const since = async () => (await db.auditLog.findMany({ where: added, orderBy: { action: "asc" }, select: { actorId: true, action: true, targetType: true, targetId: true, metadata: true } }));
    await saveSections(db, plan);
    expect(await since()).toEqual([]);

    const next = { ...plan, sections: plan.sections.map((section) => (section.slug === "tuesday" ? { ...section, name: "Tuesday night", classes: section.classes.slice(0, 1), members: [{ github: login("tue"), role: "FELLOW" as const, interviewPrep: true }, { github: login("late"), role: "TA" as const }] } : section)) };
    const gone = plan.sections.find(({ slug }) => slug === "tuesday")!.classes.slice(1).map(({ week }) => week);
    await saveSections(db, next);
    expect(await since()).toEqual([
      { actorId: null, action: "section.changed", targetType: "section", targetId: sectionId, metadata: { from: name, to: "Tuesday night", ...(gone.length > 0 ? { weeks: gone } : {}) } },
      { actorId: null, action: "section.member_added", targetType: "github_login", targetId: login("late"), metadata: { sectionId, role: "TA", interviewPrep: false } },
      { actorId: null, action: "section.member_changed", targetType: "user", targetId: tueId, metadata: { sectionId, from: "FELLOW", to: "FELLOW", interviewPrep: true } },
      { actorId: null, action: "section.member_removed", targetType: "github_login", targetId: login("log"), metadata: { sectionId, role: "TA" } },
    ]);
    await saveSections(db, plan);
  });

  it("connects someone who signed in before they were added", async () => {
    const { userId } = await viewer("early");
    await saveSections(db, sections([{ github: login("early"), role: "FELLOW" }]));
    expect(await db.sectionMember.findFirst({ where: { githubLogin: login("early") } })).toMatchObject({ userId });
  });

  it("refuses a fellow who is already in a section the file leaves out, and lets a file move them", async () => {
    const both = sections([{ github: login("early"), role: "FELLOW" }]);
    const [tuesday, friday] = both.sections as [(typeof both.sections)[number], (typeof both.sections)[number]];
    const mover = { github: login("early"), role: "FELLOW" as const };
    expect(await saveSections(db, { ...both, sections: [{ ...friday, members: [...friday.members, mover] }] })).toEqual({ ok: false, message: expect.stringContaining("already a fellow in tuesday") });
    expect(await saveSections(db, { ...both, sections: [{ ...tuesday, members: [] }, { ...friday, members: [...friday.members, mover] }] })).toMatchObject({ ok: true });
    await saveSections(db, both);
  });

  it("keeps a place for the GitHub account it was given to, whatever its login is", async () => {
    const lookups: string[] = [];
    const findGitHub = (number: string): FindGitHubAccount => async (name) => {
      lookups.push(name);
      return { ok: true, account: { id: `${number}-${RUN}`, login: name, name: null } };
    };
    const save = (name: string, number: string) => saveSections(db, sectionsSchema.parse({ cohort: COHORT, sections: [{ ...sections([]).sections[0], members: [{ github: login(name), role: "FELLOW" }] }] }), { findGitHub: findGitHub(number) });
    const signIn = async (email: string, githubLogin: string, number: string) => {
      const user = await db.user.create({ data: { name: email, role: "FELLOW", email: `${login(email)}@ctp-test.example`, emailVerified: true, githubLogin, accounts: { create: { providerId: "github", accountId: `${number}-${RUN}` } } } });
      return { user, slugs: (await loadHomeworkViewer(db, user)).places.map(({ sectionSlug }) => sectionSlug) };
    };
    expect(await save("moving", "100")).toMatchObject({ ok: true, lookedUp: [{ login: login("moving"), id: `100-${RUN}` }] });
    // The number decides, and the login is only for people to read.
    expect((await signIn("other", login("moving"), "200")).slugs).toEqual([]);
    const { user, slugs } = await signIn("moved", login("moved"), "100");
    expect(slugs).toEqual(["tuesday"]);
    // The same file again asks GitHub nothing, and a file with the new login keeps them in.
    expect(await save("moving", "200")).toMatchObject({ ok: true, lookedUp: [] });
    expect(lookups).toEqual([login("moving")]);
    expect(await save("moved", "100")).toMatchObject({ ok: true });
    expect(await db.sectionMember.findMany({ where: { section: { cohortId, slug: "tuesday" } }, select: { githubLogin: true, userId: true } })).toEqual([{ githubLogin: login("moved"), userId: user.id }]);
  });

  it("refuses a fellow in two sections, and dates out of order", () => {
    expect(() => sections([{ github: login("fri"), role: "FELLOW" }])).toThrow(/already a fellow in tuesday/);
    const twice = { ...sections([]), sections: [sections([]).sections[0], sections([]).sections[0]] };
    expect(sectionsSchema.safeParse(twice).error?.issues.map(({ message }) => message)).toEqual(["tuesday is there twice."]);
    const backwards = { cohort: COHORT, sections: [{ name: "T", slug: "t", members: [], classes: [{ week: 1, startsAt: "2027-02-09T18:30:00-05:00" }, { week: 2, startsAt: "2027-02-02T18:30:00-05:00" }] }] };
    expect(sectionsSchema.safeParse(backwards).success).toBe(false);
  });
});

describe("importing and publishing", () => {
  it("saves drafts, and does nothing the second time", async () => {
    expect(await importProblems(db, problems)).toMatchObject({ ok: true, problems: problems.map(() => ({ version: 1, change: "new" })) });
    expect(await db.homeworkVersion.count({ where: { item: { cohortId }, publishedAt: { not: null } } })).toBe(0);
    expect(await importProblems(db, problems)).toMatchObject({ ok: true, problems: problems.map(() => ({ version: 1, change: "unchanged" })) });
  });

  it("keeps a null answer apart from no answer", async () => {
    const test = await db.testCase.findFirst({ where: { version: { item: { cohortId, slug: "longest-name" } }, position: 3 } });
    expect(test!.expected).toEqual({ value: null });
  });

  it("makes a new version of a changed problem, and leaves the published one alone", async () => {
    const first = await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug: "longest-name" } } });
    expect(await publishVersion(db, first.id, actorId)).toBe("published");
    expect(await publishVersion(db, first.id, actorId)).toBe("already");
    expect(await publishVersion(db, "nothing", actorId)).toBe("missing");

    const changed = problems.map((problem) => (problem.slug === "longest-name" ? { ...problem, prompt: "New words." } : problem));
    expect(await importProblems(db, changed)).toMatchObject({ ok: true, problems: expect.arrayContaining([expect.objectContaining({ slug: "longest-name", version: 2, change: "changed" })]) });
    const versions = await db.homeworkVersion.findMany({ where: { itemId: first.itemId }, orderBy: { number: "asc" } });
    expect(versions.map(({ prompt, publishedAt }) => [prompt === "New words.", publishedAt !== null])).toEqual([[false, true], [true, false]]);
    expect(await db.auditLog.count({ where: { targetId: first.itemId, action: "homework.published", actorId } })).toBe(1);
  });

  it("waits for Publish before changing what fellows can use", async () => {
    const live = () => db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug: "longest-name" }, select: { hintsOn: true, versions: { orderBy: { number: "desc" }, take: 1, select: { id: true, hintsOn: true } } } });
    const without = problems.filter(({ slug }) => slug === "longest-name").map((problem) => ({ ...problem, hintsOn: false }));
    const result = await importProblems(db, without);
    if (!result.ok) throw new Error(result.errors.join());
    expect(await live()).toMatchObject({ hintsOn: true, versions: [{ id: result.problems[0]!.versionId, hintsOn: false }] });
    await publishVersion(db, result.problems[0]!.versionId, actorId);
    expect(await live()).toMatchObject({ hintsOn: false });
  });

  it("lets two drafts trade places, and refuses two in one spot", async () => {
    const drafts = problems.filter(({ slug }) => slug !== "longest-name").slice(0, 2);
    const [one, two] = drafts as [ParsedProblem, ParsedProblem];
    const swapped = [{ ...one, week: two.week, position: two.position }, { ...two, week: one.week, position: one.position }];
    expect(await importProblems(db, swapped)).toMatchObject({ ok: true });
    expect(await importProblems(db, drafts)).toMatchObject({ ok: true });
    expect(await importProblems(db, [{ ...one, week: two.week, position: two.position }])).toEqual({ ok: false, errors: [expect.stringContaining("are both week")] });
  });

  it("keeps the tracks apart: two can share a spot, and a published one keeps its track", async () => {
    const [one, two] = problems.filter(({ slug, kind }) => slug !== "longest-name" && kind !== "TOUR").slice(0, 2) as [ParsedProblem, ParsedProblem];
    const track = async () => (await db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug: one.slug }, select: { track: true } })).track;
    expect(await importProblems(db, [{ ...one, week: two.week, position: two.position, track: "DATA_SCIENCE" }])).toMatchObject({ ok: true });
    expect(await track()).toBe("DATA_SCIENCE");
    expect(await importProblems(db, [one])).toMatchObject({ ok: true });
    expect(await track()).toBe("WEB_DEV");
    expect(await importProblems(db, [{ ...problems.find(({ slug }) => slug === "longest-name")!, track: "DATA_SCIENCE" }])).toEqual({ ok: false, errors: [expect.stringContaining("track")] });
  });

  it("has tours for web dev only", async () => {
    const tour = problems.find(({ kind }) => kind === "TOUR")!;
    expect(await importProblems(db, [{ ...tour, track: "DATA_SCIENCE" }])).toEqual({ ok: false, errors: [expect.stringContaining("only for web dev")] });
  });

  it("saves nothing at all when one problem can't be saved", async () => {
    const before = await db.homeworkVersion.count({ where: { item: { cohortId } } });
    const moved = problems.map((problem) => ({ ...problem, prompt: `${problem.prompt} Again.`, position: problem.slug === "longest-name" ? 9 : problem.position }));
    expect(await importProblems(db, moved)).toEqual({ ok: false, errors: [expect.stringContaining("already out")] });
    // Drawings that fellows already made have to stay readable.
    expect(await importProblems(db, [{ ...problems.find(({ slug }) => slug === "longest-name")!, diagrams: "TABLES" }])).toEqual({ ok: false, errors: [expect.stringContaining("drawn with")] });
    expect(await importProblems(db, [{ ...problems[0]!, semesterSlug: "nowhere" }])).toEqual({ ok: false, errors: ["There's no semester called nowhere."] });
    expect(await db.homeworkVersion.count({ where: { item: { cohortId } } })).toBe(before);
  });

  it("gives the hints in order to the one reader of staff notes", async () => {
    const version = await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug: "coat-check" } } });
    const notes = await readStaffNotes(db, version.id);
    expect(notes!.hints.map(({ tier }) => tier)).toEqual([1, 2, 3, 4]);
    expect(notes!.neverSay).toContain("hash map");
  });

  it("no other code reads the staff-only tables", () => {
    const allowed = ["lib/homework/staff-notes.ts", "lib/homework/import.ts", "lib/homework/homework-db.test.ts"];
    const files = ["app", "lib", "components"].flatMap((dir) => readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map((file) => join(dir, file)));
    const readers = files.filter((file) => /\.tsx?$/.test(file) && /\bstaffNotes:\s*(true|\{)|\b(homeworkStaffNotes|hintNote|interviewFact)\b/.test(readFileSync(join(root, file), "utf8")));
    expect(readers.filter((file) => !allowed.includes(file))).toEqual([]);
  });
});
