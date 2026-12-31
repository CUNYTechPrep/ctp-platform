// Part 2 of an Interview Prep Task stays on the server until a fellow's own Part 1 is
// turned in, and who has to do one. Against the local Postgres, with fixtures of its own that go away
// in afterAll.

import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import type { AskRouter } from "../ai/classroom-router";
import { fellowPlace, loadHomeworkViewer, type HomeworkPlace } from "./access";
import { saveDraft } from "./drafts";
import { answerExcuse, askToBeExcused } from "./excuses";
import { loadProblem, loadWeeks } from "./fellow";
import { nextHint } from "./hints";
import { contentHash, importProblems } from "./import";
import { loadInterview } from "./interviewer";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { loadManagedItems, loadVersionPreview } from "./publishing";
import { readLog } from "./read-log";
import { loadReviewedWork, loadSectionGrid } from "./review";
import { saveSections, sectionsSchema } from "./sections";
import { loadStarterRepo } from "./starter-repo";
import { starterZipProblems } from "./starter-zip";
import { turnIn } from "./turn-in";
import { inSemester, twoSemesters, teaches } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the homework integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const COHORT = `parts-${RUN}`;
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;

const CLASSES = ["2027-01-29", "2027-02-05", "2027-02-12"].map((day, index) => ({ week: index + 1, startsAt: `${day}T20:00:00Z` }));
const NOW = new Date("2027-02-01T12:00:00Z");
const REPO = "https://github.com/example/notes";
const LINK = `${REPO}/pull/1`;

let all: ParsedProblem[] = [];
let cohortId = "";
let unassigned = "";
const people: Record<string, { id: string; place: HomeworkPlace }> = {};

const named = (slug: string) => all.find((problem) => problem.slug === slug)!;
/** A Part 2 made from another example, so it has hints, an interviewer or good turns to ask for. */
const partTwo = (slug: string, from: string, position: number): ParsedProblem => ({ ...named(from), slug, title: `Secret ${slug}`, week: 2, position, opensAfter: "tidy-notes", interviewPrep: true });
const itemId = async (slug: string) => (await db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug } })).id;
const versionId = async (slug: string) => (await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug } }, orderBy: { number: "desc" } })).id;
const who = async (name: string, slug: string) => ({ place: people[name]!.place, userId: people[name]!.id, itemId: await itemId(slug), now: NOW });
const save = async (name: string, slug: string, body: string) =>
  saveDraft(db, { ...(await who(name, slug)), input: { openedBy: people[name]!.id, versionId: await versionId(slug), expectedUpdatedAt: null, body } });
const submit = async (name: string, slug: string, expectedUpdatedAt: string | null, now = NOW) =>
  turnIn(db, { ...(await who(name, slug)), now, expectedUpdatedAt, versionId: await versionId(slug), openedBy: people[name]!.id, lateIsFine: true });
async function turnInPartOne(name: string, now = NOW) {
  const draft = await save(name, "tidy-notes", LINK);
  if (!draft.ok) throw new Error(draft.reason);
  expect(await submit(name, "tidy-notes", draft.updatedAt.toISOString(), now)).toMatchObject({ ok: true });
}
const weeks = (name: string) => loadWeeks(db, people[name]!.place, people[name]!.id, NOW);
const problem = (name: string, slug: string, week = 2) => loadProblem(db, people[name]!.place, people[name]!.id, week, slug);
const viewerOf = async (name: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { email: `${name}-${RUN}@ctp-test.example` } }));
const grid = async (week: number | null, now = NOW) => {
  const section = await db.section.findFirstOrThrow({ where: { cohortId, slug: "friday" }, select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true } });
  return loadSectionGrid(db, { ...section, mayAnswer: true }, week, now);
};

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const fellow = (name: string) => ({ github: `${name}-${RUN}`, role: "FELLOW" });
  const sections = [
    { name: "Friday", slug: "friday", classes: CLASSES, members: [fellow("ana"), fellow("bo"), fellow("dee"), fellow("eli"), { github: `ta-${RUN}`, role: "TA" }] },
    { name: "Tuesday", slug: "tuesday", classes: CLASSES, members: [fellow("cy"), { github: `teacher-${RUN}`, role: "INSTRUCTOR" }] },
  ];
  expect(await saveSections(db, sectionsSchema.parse({ cohort: COHORT, sections }))).toMatchObject({ ok: true });
  for (const name of ["ana", "bo", "cy", "dee", "eli", "ta", "teacher"]) {
    const user = await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}`, ...(name === "ta" ? teaches("TA") : name === "teacher" ? teaches("INSTRUCTOR") : {}) } });
    const place = fellowPlace(await loadHomeworkViewer(db, user));
    if (place) people[name] = { id: user.id, place };
  }
  // Everyone but Dee is on a team without a project.
  unassigned = (await db.team.create({ data: { ...inSemester(cohortId), track: "WEB_DEV", name: "Unassigned", noProject: true, members: { create: ["ana", "bo", "cy", "eli"].map((name) => ({ userId: people[name]!.id, joinedAt: new Date("2027-01-20T12:00:00Z") })) } } })).id;
  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).map((one) => ({ ...one, folder: one.folder.replace("spring-2027", COHORT) })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  // A quiz opens on its own (questions-db.test.ts).
  all = parsed.problems.filter(({ quiz }) => !quiz);
  const interviewed = all.find(({ interview, kind }) => interview && kind === "CODE")!;
  const hinted = all.find(({ interview, hintsOn, kind }) => !interview && hintsOn && kind === "CODE") ?? { ...interviewed, interview: null };
  all.push(partTwo("secret-chat", interviewed.slug, 16), { ...partTwo("secret-hints", hinted.slug, 17), interview: null }, partTwo("secret-entry", "self-advocacy-2", 18));
  // Part 2 is first in the list, so the import can't count on the order.
  const result = await importProblems(db, [...all].reverse());
  if (!result.ok) throw new Error(result.errors.join("\n"));
  for (const item of [...all].sort((a, b) => a.week - b.week)) expect(await publishVersion(db, await versionId(item.slug), null)).toBe("published");
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetId: { in: (await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } })).map(({ id }) => id) } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

const SECRETS = ["two-notebooks", "secret-chat", "secret-hints", "secret-entry"];
const chats = async (name: string) => loadInterview(db, await who(name, "secret-chat"), false);
const router: AskRouter = vi.fn(async () => ({ ok: false as const, reason: "unavailable" as const, tokensIn: 0, tokensOut: 0 }));

describe("before Part 1 is in", () => {
  it("says that something opens later, and nothing about what", async () => {
    const second = (await weeks("ana")).find(({ week }) => week === 2)!;
    expect(second.waiting).toEqual(SECRETS.map(() => ({ week: 1, slug: "tidy-notes", title: "Notes that go missing", optional: false })));
    expect(second.items.some(({ interviewPrep }) => interviewPrep)).toBe(false);
    const sent = JSON.stringify(await weeks("ana"));
    for (const secret of [...SECRETS, "Two notebooks", "Secret"]) expect(sent).not.toContain(secret);
  });

  it("is the same for one week by itself, which the bar on a problem's page reads", async () => {
    const every = await weeks("ana");
    expect(every.length).toBeGreaterThan(1);
    for (const one of every) expect(await loadWeeks(db, people.ana!.place, people.ana!.id, NOW, false, one.week)).toEqual([one]);
    expect(await loadWeeks(db, people.ana!.place, people.ana!.id, NOW, false, 90)).toEqual([]);
  });

  it("gives nothing away on any other way in, also when Part 1 is only started", async () => {
    expect(await save("ana", "tidy-notes", LINK)).toMatchObject({ ok: true });
    for (const slug of SECRETS) {
      expect(await problem("ana", slug)).toBeNull();
      expect(await save("ana", slug, "early")).toEqual({ ok: false, reason: "missing" });
      expect(await submit("ana", slug, null)).toEqual({ ok: false, reason: "missing" });
      expect(await askToBeExcused(db, await who("ana", slug), "Away", NOW)).toBe("missing");
    }
    expect(await nextHint(db, { ...(await who("ana", "secret-hints")), ask: true })).toBeNull();
    expect(await chats("ana")).toBeNull();
    expect(await readLog(db, await who("ana", "secret-entry"), "me: hello", router)).toEqual({ result: "missing" });
    expect(router).not.toHaveBeenCalled();
    expect(await db.submission.count({ where: { userId: people.ana!.id, item: { slug: { in: SECRETS } } } })).toBe(0);
  });

  it("stays closed when they're only excused from Part 1", async () => {
    expect(await askToBeExcused(db, await who("eli", "tidy-notes"), "Away", NOW)).toBe("asked");
    const request = await db.excuseRequest.findFirstOrThrow({ where: { userId: people.eli!.id } });
    expect(await answerExcuse(db, await viewerOf("ta"), request.id, { approve: true, askedAt: request.askedAt }, NOW)).toBe("answered");
    expect(await problem("eli", "two-notebooks")).toBeNull();
    const row = (await grid(null)).rows.find(({ name }) => name === "eli")!;
    // Part 2 isn't held against them.
    expect(row.cells.filter(({ progress }) => progress === "waiting")).toHaveLength(SECRETS.length);
    expect(row.pastDue).toBe(0);
  });
});

describe("turning in Part 1", () => {
  it("takes the link to a pull request, and nothing else", async () => {
    for (const body of ["later", REPO, `${LINK}/files`, "http://github.com/example/notes/pull/1", "javascript:alert(1)"]) {
      await db.submission.deleteMany({ where: { userId: people.bo!.id } });
      const draft = await save("bo", "tidy-notes", body);
      expect(await submit("bo", "tidy-notes", draft.ok ? draft.updatedAt.toISOString() : null)).toMatchObject({ ok: false, reason: "unfinished" });
      expect(await problem("bo", "two-notebooks")).toBeNull();
    }
    await db.submission.deleteMany({ where: { userId: people.bo!.id } });
  });

  it("opens Part 2 for that fellow only, whichever class they're in", async () => {
    await turnInPartOne("cy");
    expect(await problem("cy", "two-notebooks")).toMatchObject({ kind: "REPO", title: "Two notebooks", hintsOn: false });
    const second = (await weeks("cy")).find(({ week }) => week === 2)!;
    expect(second.waiting).toEqual([]);
    expect(second.items.map(({ slug }) => slug)).toEqual(expect.arrayContaining(SECRETS));
    expect(await chats("cy")).not.toBeNull();
    for (const other of ["ana", "bo", "eli"]) expect(await problem(other, "two-notebooks")).toBeNull();
  });

  it("wants another pull request for Part 2", async () => {
    const turnInPartTwo = async (link: string) => {
      await db.submission.deleteMany({ where: { userId: people.cy!.id, item: { slug: "two-notebooks" } } });
      const draft = await save("cy", "two-notebooks", link);
      return submit("cy", "two-notebooks", draft.ok ? draft.updatedAt.toISOString() : null);
    };
    expect(await turnInPartTwo(LINK.replace("example", "Example"))).toMatchObject({ ok: false, reason: "unfinished", message: expect.stringContaining("another part") });
    expect(await turnInPartTwo(`${REPO}/pull/2`)).toMatchObject({ ok: true });
  });

  it("keeps what's turned in until there's another pull request, also a link to a repo from before", async () => {
    const mine = { userId: people.cy!.id, item: { slug: "tidy-notes" } };
    await db.submission.updateMany({ where: mine, data: { body: REPO } });
    const change = async (body: string) => {
      const { updatedAt } = await db.submission.findFirstOrThrow({ where: mine });
      return saveDraft(db, { ...(await who("cy", "tidy-notes")), input: { openedBy: people.cy!.id, versionId: await versionId("tidy-notes"), expectedUpdatedAt: updatedAt.toISOString(), body } });
    };
    const { updatedAt } = await db.submission.findFirstOrThrow({ where: mine });
    expect(await submit("cy", "tidy-notes", updatedAt.toISOString())).toMatchObject({ ok: true });
    expect(await change(`${REPO}/pull`)).toMatchObject({ ok: false, reason: "not-a-pull" });
    expect(await db.submission.findFirstOrThrow({ where: mine })).toMatchObject({ body: REPO, status: "SUBMITTED" });
    expect(await change(`${REPO}/pull/3`)).toMatchObject({ ok: true });
  });

  it("works the same way when it's late", async () => {
    await turnInPartOne("bo", new Date("2027-02-20T12:00:00Z"));
    expect(await problem("bo", "two-notebooks")).not.toBeNull();
    const work = await db.submission.findFirstOrThrow({ where: { userId: people.bo!.id } });
    expect(await loadReviewedWork(db, await viewerOf("ta"), work.id, NOW)).toMatchObject({ kind: "REPO", body: LINK, progress: "turned-in-late", share: null });
  });
});

describe("who it's for", () => {
  const LATER = new Date("2027-03-01T12:00:00Z");
  const cellOf = async (name: string, now = NOW, week = 1) => {
    const { columns, rows } = await grid(week, now);
    const row = rows.find((candidate) => candidate.name === name)!;
    return { row, cell: row.cells[columns.findIndex(({ title }) => title === (week === 1 ? "Notes that go missing" : "Two notebooks"))]! };
  };

  it("is there for everyone at the end of its week, and optional for who has a project", async () => {
    const first = async (name: string) => (await weeks(name)).find(({ week }) => week === 1)!;
    for (const [name, optional] of [["ana", false], ["dee", true]] as const) {
      expect((await first(name)).items.at(-1)).toMatchObject({ slug: "tidy-notes", interviewPrep: true, optional });
      expect((await first(name)).items.filter((item) => item.optional)).toHaveLength(optional ? 1 : 0);
    }
    expect((await weeks("dee")).find(({ week }) => week === 2)!.waiting.map(({ optional }) => optional)).toEqual(SECRETS.map(() => true));
    expect(await problem("dee", "tidy-notes", 1)).toMatchObject({ optional: true, due: null });
    expect(await problem("ana", "tidy-notes", 1)).toMatchObject({ optional: false, due: new Date(CLASSES[1]!.startsAt) });
    expect(await problem("dee", "two-notebooks")).toBeNull();
  });

  it("doesn't go by the sections file", async () => {
    await db.sectionMember.updateMany({ where: { userId: people.dee!.id }, data: { interviewPrep: true } });
    expect(await problem("dee", "tidy-notes", 1)).toMatchObject({ optional: true });
    await db.sectionMember.updateMany({ where: { userId: people.dee!.id }, data: { interviewPrep: false } });
  });

  it("shows staff all of it", async () => {
    const { place } = people.ana!;
    const { userId } = await viewerOf("ta");
    const seen = (await loadWeeks(db, place, userId, NOW, true)).flatMap(({ items }) => items);
    expect(seen.map(({ slug }) => slug)).toEqual(expect.arrayContaining(["tidy-notes", ...SECRETS]));
    expect(seen.some(({ optional }) => optional)).toBe(false);
    expect(await loadProblem(db, place, userId, 2, "two-notebooks", true)).not.toBeNull();
  });

  it("is on the grid as required or optional, also in a week without Part 1", async () => {
    const [ana, bo, dee] = await Promise.all(["ana", "bo", "dee"].map((name) => cellOf(name, NOW, 2)));
    expect([ana, bo, dee].map((one) => [one!.cell.progress, one!.cell.optional])).toEqual([["waiting", false], ["not-started", false], ["waiting", true]]);
    expect(bo!.row.open - ana!.row.open).toBe(SECRETS.length);
    // Dee is on no team, so there's no team tour.
    expect(dee!.row.open).toBe(ana!.row.open - 1);
  });

  it("has nothing to be excused from when it's optional", async () => {
    expect(await askToBeExcused(db, await who("dee", "tidy-notes"), "Away", NOW)).toBe("optional");
    expect(await db.excuseRequest.count({ where: { userId: people.dee!.id } })).toBe(0);
  });

  it("is never late or missing when it's optional, can always change, and opens Part 2", async () => {
    const before = await cellOf("dee", LATER);
    expect(before.cell).toMatchObject({ progress: "not-started", optional: true });
    await turnInPartOne("dee", LATER);
    const after = await cellOf("dee", LATER);
    expect(after.cell).toMatchObject({ progress: "turned-in", optional: true });
    // Nobody gains or loses a count by it.
    expect([after.row.open, after.row.settled, after.row.pastDue]).toEqual([before.row.open, before.row.settled, before.row.pastDue]);
    expect(await loadReviewedWork(db, await viewerOf("ta"), after.cell.submissionId!, LATER)).toMatchObject({ progress: "turned-in", optional: true, due: null });
    expect(await problem("dee", "two-notebooks")).toMatchObject({ optional: true });
    const { updatedAt } = await db.submission.findFirstOrThrow({ where: { userId: people.dee!.id } });
    expect(await saveDraft(db, { ...(await who("dee", "tidy-notes")), now: LATER, input: { openedBy: people.dee!.id, versionId: await versionId("tidy-notes"), expectedUpdatedAt: updatedAt.toISOString(), body: `${REPO}/pull/9` } })).toMatchObject({ ok: true });
  });

  it("follows their team from the day they move, and keeps what they turned in", async () => {
    const mine = { userId: people.dee!.id };
    const stay = await db.teamMember.create({ data: { ...mine, teamId: unassigned, joinedAt: new Date("2027-02-08T12:00:00Z") } });
    // Week 1 was due before that, and Week 2 wasn't.
    expect((await cellOf("dee", LATER)).cell).toMatchObject({ progress: "turned-in", optional: true });
    expect((await cellOf("dee", LATER, 2)).cell).toMatchObject({ progress: "past-due", optional: false });
    await db.teamMember.update({ where: { id: stay.id }, data: { leftAt: new Date("2027-02-20T12:00:00Z") } });
    expect((await cellOf("dee", LATER, 2)).cell).toMatchObject({ progress: "not-started", optional: true });
    expect((await cellOf("dee", LATER)).cell).toMatchObject({ progress: "turned-in" });
    await db.teamMember.delete({ where: { id: stay.id } });
  });

  it("asks once about teams, however many people and tasks there are", async () => {
    const asked = vi.spyOn(db.teamMember, "findMany");
    await grid(null);
    await weeks("ana");
    expect(asked).toHaveBeenCalledTimes(2);
    asked.mockRestore();
  });
});

describe("the starter code", () => {
  const sha256 = (bytes: Uint8Array | undefined | null) => bytes && createHash("sha256").update(bytes).digest("hex");
  const zip = () => named("tidy-notes").starterZip!;
  const download = async (name: string, more: { versionId?: string; slug?: string } = {}) => loadStarterRepo(db, await viewerOf(name), { itemId: await itemId(more.slug ?? "tidy-notes"), versionId: more.versionId, now: NOW });

  it("comes out as the same bytes that went in, for whoever has the task", async () => {
    // It's optional for Dee, who can do it too.
    for (const name of ["ana", "dee", "ta", "teacher"]) {
      const found = await download(name);
      expect([found?.slug, sha256(found?.content)], name).toEqual(["tidy-notes", sha256(zip())]);
    }
    expect(starterZipProblems((await download("ana"))!.content)).toEqual([]);
    expect(await download("teacher", { versionId: await versionId("tidy-notes") })).not.toBeNull();
    expect(await download("ana", { versionId: await versionId("tidy-notes") })).toBeNull();
    expect(await problem("ana", "tidy-notes", 1)).toMatchObject({ starterRepo: { bytes: zip().length }, startsFrom: null });
  });

  it("is only with the first part, and the next one says where it is", async () => {
    expect(await problem("cy", "two-notebooks")).toMatchObject({ starterRepo: null, startsFrom: { week: 1, slug: "tidy-notes", title: "Notes that go missing" } });
    expect(await download("cy", { slug: "two-notebooks" })).toBeNull();
    // Other homework that waits for Part 1 has nothing to do with its code.
    expect(await problem("cy", "secret-hints")).toMatchObject({ starterRepo: null, startsFrom: null });
    expect(await loadVersionPreview(db, await viewerOf("teacher"), await versionId("two-notebooks"))).toMatchObject({ slug: "two-notebooks", startsFrom: { slug: "tidy-notes" } });
  });

  it("is replaced by another import, as a draft", async () => {
    expect(await importProblems(db, [named("tidy-notes")])).toMatchObject({ problems: [{ change: "unchanged" }] });
    const other = new Uint8Array([...zip(), 0]);
    expect(await importProblems(db, [{ ...named("tidy-notes"), title: "A newer title", starterZip: other }])).toMatchObject({ problems: [{ change: "changed" }] });
    const draft = await versionId("tidy-notes");
    expect(sha256((await download("teacher", { versionId: draft }))?.content)).toBe(sha256(other));
    expect(sha256((await download("ana"))?.content)).toBe(sha256(zip()));
    // The next part names the version that's on the fellow's own page, and its preview names the draft.
    expect((await problem("cy", "two-notebooks"))?.startsFrom).toMatchObject({ title: "Notes that go missing" });
    expect((await loadVersionPreview(db, await viewerOf("teacher"), await versionId("two-notebooks")))?.startsFrom).toMatchObject({ title: "A newer title", versionId: draft });
    // A draft that takes the zip out has nothing to go on with.
    expect(await importProblems(db, [{ ...named("tidy-notes"), title: "Without code", starterZip: null }])).toMatchObject({ problems: [{ change: "changed" }] });
    expect((await loadVersionPreview(db, await viewerOf("teacher"), await versionId("two-notebooks")))?.startsFrom).toBeNull();
    await db.homeworkVersion.delete({ where: { id: await versionId("tidy-notes") } });
    await db.homeworkVersion.delete({ where: { id: draft } });
  });
});

describe("importing the two parts", () => {
  const base = { interviewPrep: true, kind: "REPO", week: 3 } as const;
  const make = (slug: string, position: number, more: Partial<ParsedProblem> = {}): ParsedProblem => ({ ...named("two-notebooks"), ...base, slug, title: slug, position, opensAfter: null, ...more });

  it("refuses a Part 2 that some of its fellows could never open", async () => {
    const refused = async (...problems: ParsedProblem[]) => {
      const result = await importProblems(db, problems);
      return result.ok ? "saved" : result.errors[0];
    };
    expect(await refused(make("b", 2, { opensAfter: "nowhere" }))).toMatch(/there's nothing with that name/);
    expect(await refused(make("a", 3), make("b", 2, { opensAfter: "a" }))).toMatch(/has to come later/);
    expect(await refused(make("a", 1), make("b", 2, { opensAfter: "a", interviewPrep: false }))).toMatch(/optional for most fellows/);
    expect(await refused(make("a", 1, { sectionSlug: "friday" }), make("b", 2, { opensAfter: "a" }))).toMatch(/only one section/);
    expect(await db.homeworkItem.count({ where: { cohortId, week: 3 } })).toBe(0);
  });

  it("can't open a published Part 2 to everyone, or move Part 1 behind it", async () => {
    expect(await importProblems(db, [{ ...named("two-notebooks"), opensAfter: null }])).toMatchObject({ ok: false });
    expect(await importProblems(db, [{ ...named("two-notebooks"), interviewPrep: false }])).toMatchObject({ ok: false });
    expect(await importProblems(db, [make("a", 1), make("b", 2, { opensAfter: "a" })])).toMatchObject({ ok: true });
    expect(await importProblems(db, [make("a", 4)])).toMatchObject({ ok: false, errors: [expect.stringMatching(/b opens after a, so it has to come later/)] });
  });

  it("publishes Part 1 first, and tells the instructor what waits for what", async () => {
    expect(await publishVersion(db, await versionId("b"), null)).toBe("opens-after");
    expect((await loadManagedItems(db, [{ semesterId: inSemester(cohortId).semesterId, track: "WEB_DEV" }])).find(({ title }) => title === "b")).toMatchObject({ opensAfter: "a", interviewPrep: true });
    expect(await loadVersionPreview(db, await viewerOf("teacher"), await versionId("b"))).toMatchObject({ opensAfter: "a", interviewPrep: true });
    expect(await publishVersion(db, await versionId("a"), null)).toBe("published");
    expect(await publishVersion(db, await versionId("b"), null)).toBe("published");
  });

  it("won't publish a draft whose fellows a later import changed", async () => {
    expect(await importProblems(db, [make("d", 5)])).toMatchObject({ ok: true });
    const seen = await versionId("d");
    expect(await importProblems(db, [make("d", 5, { interviewPrep: false })])).toMatchObject({ ok: true });
    expect(await publishVersion(db, seen, null)).toBe("newer-draft");
    expect(await problem("dee", "d", 3)).toBeNull();
    expect(await publishVersion(db, await versionId("d"), null)).toBe("published");
  });

  it("doesn't name a Part 2 that a Part 3 waits for", async () => {
    expect(await importProblems(db, [make("c", 3, { opensAfter: "b" })])).toMatchObject({ ok: true });
    expect(await publishVersion(db, await versionId("c"), null)).toBe("published");
    expect((await weeks("ana")).find(({ week }) => week === 3)!.waiting).toEqual([{ week: 3, slug: "a", title: "a", optional: false }]);
  });

  it("won't delete Part 1 from under Part 2", async () => {
    await expect(db.homeworkItem.delete({ where: { id: await itemId("a") } })).rejects.toThrow();
  });

  it("gives a saved task its new name in the backup sheet, without a new version", async () => {
    const heading = async () => (await db.homeworkItem.findUniqueOrThrow({ where: { id: await itemId("tidy-notes") } })).sheetHeading;
    const before = await versionId("tidy-notes");
    await db.homeworkItem.update({ where: { id: await itemId("tidy-notes") }, data: { sheetHeading: "W1 Small task: Notes that go missing" } });
    expect(await importProblems(db, [named("tidy-notes")])).toMatchObject({ ok: true, problems: [{ change: "unchanged" }] });
    expect(await heading()).toBe("W1 Interview Prep Task: Notes that go missing");
    expect(await versionId("tidy-notes")).toBe(before);
  });

  it("leaves the hash of every other problem as it was", () => {
    const { opensAfter, interviewPrep, ...before } = named("longest-name");
    expect([opensAfter, interviewPrep]).toEqual([null, false]);
    expect(contentHash(before as ParsedProblem)).toBe(contentHash(named("longest-name")));
    expect(contentHash({ ...named("longest-name"), interviewPrep: true })).not.toBe(contentHash(named("longest-name")));
  });
});
