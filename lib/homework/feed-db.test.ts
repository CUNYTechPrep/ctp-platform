// Who gets a fellow's homework on the dashboard or the private page, and what's in it, against the local
// Postgres. Fixtures carry a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import type { ExcuseStatus, HomeworkKind } from "../../generated/prisma/enums";
import { loadHomeworkViewer } from "./access";
import { hasHomeworkFeed, loadFromBefore, loadHomeworkFeed } from "./feed";
import { loadEntryWork } from "./entry-work";
import { loadAgentLogs } from "./load-agent-logs";
import { loadProblem } from "./fellow";
import { loadReviewedWork } from "./review";
import { saveSections, sectionsSchema } from "./sections";
import { inSemester, twoSemesters, nowTeaches, teaches } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the homework integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const COHORT = `feed-${RUN}`;
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;

const NOW = new Date("2027-02-10T12:00:00Z");
const day = (date: number) => new Date(`2027-02-${String(date).padStart(2, "0")}T12:00:00Z`);
/** Week 1 is due on February 5 in both sections. */
const CLASSES = ["2027-01-29T20:00:00Z", "2027-02-05T20:00:00Z"].map((startsAt, index) => ({ week: index + 1, startsAt }));

let cohortId = "";
const ids: Record<string, string> = {};
const items: Record<string, { id: string; versionId: string }> = {};

const viewer = async (who: string) => loadHomeworkViewer(db, { id: ids[who]!, githubLogin: `${who}-${RUN}` });
const feed = async (reader: string, fellow = "ana") => {
  const who = await viewer(reader);
  const found = await loadHomeworkFeed(db, who, ids[fellow]!, NOW);
  // The link on the profile goes by this one, so the two have to agree in every case here.
  expect(await hasHomeworkFeed(db, who, ids[fellow]!)).toBe(found !== null);
  return found;
};
const short = async (reader: string, fellow = "ana") => (await feed(reader, fellow))?.items.map(({ title, state }) => `${title}: ${state}`) ?? null;
const sectionId = async (slug: string) => (await db.section.findFirstOrThrow({ where: { cohortId, slug } })).id;

const submit = async (slug: string, at: Date, status: "SUBMITTED" | "DRAFT" = "SUBMITTED") =>
  (await db.submission.create({ data: { userId: ids.ana!, itemId: items[slug]!.id, versionId: items[slug]!.versionId, status, submittedAt: status === "SUBMITTED" ? at : null, body: "What they wrote" } })).id;
const ask = (slug: string, status: ExcuseStatus, askedAt: Date, decidedAt: Date | null = null) => db.excuseRequest.create({ data: { userId: ids.ana!, itemId: items[slug]!.id, status, reason: "A private reason", askedAt, decidedAt } });

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const member = (name: string, role: "FELLOW" | "TA" | "INSTRUCTOR") => ({ github: `${name}-${RUN}`, role });
  await saveSections(
    db,
    sectionsSchema.parse({
      cohort: COHORT,
      sections: [
        { name: "Friday", slug: "friday", classes: CLASSES, members: [member("ana", "FELLOW"), member("bo", "FELLOW"), member("frita", "TA"), member("teacher", "INSTRUCTOR")] },
        { name: "Tuesday", slug: "tuesday", classes: CLASSES, members: [member("cy", "FELLOW"), member("tuta", "TA")] },
      ],
    }),
  );
  for (const name of ["ana", "bo", "cy", "frita", "tuta", "teacher", "staff", "partner"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}`, role: name === "staff" ? "STAFF" : name === "partner" ? "EPL_PARTNER" : "FELLOW", ...(name === "frita" || name === "tuta" ? teaches("TA") : name === "teacher" ? teaches("INSTRUCTOR") : {}) } })).id;
    await viewer(name);
  }
  const add = async (slug: string, position: number, kind: HomeworkKind, section: string | null = null) => {
    const item = await db.homeworkItem.create({
      data: { ...inSemester(cohortId), sectionId: section && (await sectionId(section)), week: 1, position, slug, kind, sheetHeading: slug, versions: { create: { number: 1, title: slug, prompt: "Say it", contentHash: slug, publishedAt: day(1) } } },
      include: { versions: true },
    });
    items[slug] = { id: item.id, versionId: item.versions[0]!.id };
  };
  await add("code", 1, "CODE");
  await add("design", 2, "WRITING");
  await add("entry", 3, "ENTRY");
  await add("other", 4, "WRITING");
  await add("friday-only", 5, "WRITING", "friday");
});

beforeEach(async () => {
  await db.excuseRequest.deleteMany({ where: { item: { cohortId } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
});

afterAll(async () => {
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

describe("what's in the feed", () => {
  it("has what was turned in and asked, newest first", async () => {
    await submit("code", day(3));
    await submit("design", day(6));
    await submit("other", day(4), "DRAFT");
    await ask("friday-only", "DECLINED", day(2), day(7));
    await ask("entry", "ASKED", day(5));
    expect(await short("ana")).toEqual(["friday-only: not-excused", "design: turned-in-late", "entry: excuse-asked", "code: turned-in"]);
  });

  it("never calls excused work late, and says it once", async () => {
    await submit("code", day(6));
    await ask("code", "APPROVED", day(4), day(5));
    await ask("entry", "APPROVED", day(4), day(5));
    expect(await short("ana")).toEqual(["code: turned-in", "entry: excused"]);
  });

  it("has nothing of the work itself, and no reasons", async () => {
    await submit("code", day(3));
    await ask("entry", "ASKED", day(5));
    for (const reader of ["ana", "frita"]) {
      const all = JSON.stringify(await feed(reader));
      expect(all).not.toContain("What they wrote");
      expect(all).not.toContain("private reason");
    }
  });

  it("has the note on an answer that was picked for class", async () => {
    const id = await submit("code", day(3));
    await db.shareFlag.create({ data: { submissionId: id, note: "Say why." } });
    expect((await feed("ana"))!.items[0]!.shared).toEqual({ note: "Say why." });
    expect((await feed("frita"))!.items[0]!.shared).toEqual({ note: "Say why." });
  });

  it("links each reader to a page they can open", async () => {
    const id = await submit("code", day(3));
    await ask("entry", "ASKED", day(2));
    expect((await feed("ana"))!.items.map(({ href }) => href)).toEqual(["/homework/week/1/code", "/homework/week/1/entry"]);
    for (const reader of ["frita", "teacher"]) {
      expect((await feed(reader))!.items.map(({ href }) => href)).toEqual([`/homework/review/${id}`, "/homework/review?section=friday&week=1"]);
      expect(await loadReviewedWork(db, await viewer(reader), id, NOW)).not.toBeNull();
    }
  });
});

describe("what's still to do", () => {
  const todo = async (reader: string, now = NOW) => (await loadHomeworkFeed(db, await viewer(reader), ids.ana!, now))?.todo.map(({ title, state }) => `${title}: ${state}`) ?? null;

  it("has assigned and started homework, for the fellow and the people who read their work", async () => {
    await submit("code", day(3));
    await submit("design", day(3), "DRAFT");
    await ask("entry", "ASKED", day(3));
    for (const reader of ["ana", "frita", "tuta", "teacher"]) {
      expect(await todo(reader, day(4))).toEqual(["design: started", "other: not-started", "friday-only: not-started"]);
      expect(await todo(reader)).toEqual(["design: past-due", "other: past-due", "friday-only: past-due"]);
      expect(await short(reader)).toEqual(["entry: excuse-asked", "code: turned-in"]);
    }
    expect((await feed("ana"))!.todo.map(({ startedLate }) => startedLate)).toEqual([true, false, false]);
    for (const reader of ["bo", "cy", "staff", "partner"]) expect(await todo(reader)).toBeNull();
    expect(JSON.stringify(await feed("frita"))).not.toContain("What they wrote");
  });

  it("has the due date, and a page each reader can open", async () => {
    const first = async (reader: string) => (await feed(reader))!.todo[0]!;
    expect(await first("ana")).toMatchObject({ at: new Date(CLASSES[1]!.startsAt), href: "/homework/week/1/code" });
    expect((await first("frita")).href).toBe("/homework/review?section=friday&week=1");
  });

  it("starts with what's due first, and ends with what has no date", async () => {
    const later = await db.homeworkItem.create({ data: { ...inSemester(cohortId), week: 2, position: 1, slug: "later", kind: "CODE", sheetHeading: "later", versions: { create: { number: 1, title: "later", prompt: "Say it", contentHash: "later", publishedAt: day(1) } } } });
    try {
      expect((await feed("ana"))!.todo.at(-1)).toMatchObject({ title: "later", state: "not-started", at: null });
    } finally {
      await db.homeworkItem.delete({ where: { id: later.id } });
    }
  });

  it("says nothing about homework that isn't open to them", async () => {
    const add = (slug: string, rest: { opensAfterId?: string; interviewPrep?: boolean }, publishedAt: Date | null) =>
      db.homeworkItem.create({ data: { ...inSemester(cohortId), week: 1, position: 9, slug, kind: "CODE", sheetHeading: slug, ...rest, versions: { create: { number: 1, title: slug, prompt: "Say it", contentHash: slug, publishedAt } } } });
    const added = [await add("part-2", { opensAfterId: items.code!.id }, day(1)), await add("prep", { interviewPrep: true }, day(1)), await add("draft", {}, null)];
    const team = await db.team.create({ data: { ...inSemester(cohortId), track: "WEB_DEV", name: "Unassigned", noProject: true } });
    // Without this it would go out with the class of week 1.
    await db.homeworkDate.createMany({ data: (await db.section.findMany({ where: { cohortId }, select: { id: true } })).map(({ id }) => ({ sectionId: id, itemId: added[2]!.id, held: true })) });
    try {
      for (const reader of ["ana", "teacher"]) expect(await todo(reader)).toEqual(["code: past-due", "design: past-due", "entry: past-due", "other: past-due", "friday-only: past-due"]);
      await submit("code", day(3));
      expect(await todo("ana")).toContain("part-2: past-due");
      // It's optional for someone with a project, so it isn't still to do and never late, and it can be used as evidence.
      expect((await feed("ana"))!.optional).toMatchObject([{ title: "prep", state: "not-started", at: null }]);
      const id = (await db.submission.create({ data: { userId: ids.ana!, itemId: added[1]!.id, versionId: (await db.homeworkVersion.findFirstOrThrow({ where: { itemId: added[1]!.id } })).id, status: "DRAFT", body: "What they wrote" } })).id;
      const evidence = async () => (await loadEntryWork(db, await viewer("ana"), ids.ana!, 1, NOW))!.items.find(({ title }) => title === "prep");
      expect(await evidence()).toMatchObject({ state: "started", submissionId: null });
      await db.submission.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: day(9) } });
      expect(await short("ana")).toContain("prep: turned-in");
      expect(await evidence()).toMatchObject({ submissionId: id });
      // On a team without a project it's required, so the same work is late.
      await db.teamMember.create({ data: { teamId: team.id, userId: ids.ana!, joinedAt: day(1) } });
      expect(await short("ana")).toContain("prep: turned-in-late");
      await db.submission.delete({ where: { id } });
      expect(await todo("ana")).toContain("prep: past-due");
    } finally {
      await db.team.delete({ where: { id: team.id } });
      await db.submission.deleteMany({ where: { itemId: { in: added.map(({ id }) => id) } } });
      await db.homeworkItem.deleteMany({ where: { id: { in: added.map(({ id }) => id) } } });
    }
  });
});

describe("who gets it", () => {
  it("is the fellow, the TAs of the track and the instructor, and nobody else", async () => {
    await submit("code", day(3));
    await submit("friday-only", day(3));
    for (const reader of ["ana", "frita", "tuta", "teacher"]) expect((await feed(reader))?.items).toHaveLength(2);
    // Another fellow in the section, one in the other section, platform staff and a partner.
    for (const reader of ["bo", "cy", "staff", "partner"]) expect(await feed(reader)).toBeNull();
  });

  it("tells their own people that nothing is turned in yet, and nobody else", async () => {
    expect(await feed("ana")).toMatchObject({ own: true, items: [] });
    expect(await feed("frita")).toMatchObject({ own: false, items: [] });
    expect(await feed("cy")).toBeNull();
  });

  it("isn't there for people who aren't fellows", async () => {
    for (const person of ["frita", "teacher", "staff", "partner"]) for (const reader of [person, "teacher"]) expect(await feed(reader, person)).toBeNull();
  });

  it("isn't there for a fellow of an earlier cohort who is a TA now", async () => {
    await submit("code", day(3));
    const next = await db.cohort.create({ data: { name: `feed-next-${RUN}`, ...twoSemesters(`feed-next-${RUN}`) } });
    await db.section.create({ data: { ...inSemester(next.id), name: "Friday", slug: "friday", members: { create: { githubLogin: `ana-${RUN}`, userId: ids.ana!, role: "TA" } } } });
    await db.user.update({ where: { id: ids.ana! }, data: nowTeaches("TA") });
    try {
      for (const reader of ["ana", "teacher"]) expect(await feed(reader)).toBeNull();
    } finally {
      await db.user.update({ where: { id: ids.ana! }, data: { extraRoles: [], teachingTracks: { delete: true } } });
      await db.cohort.delete({ where: { id: next.id } });
    }
  });
});

it("shows someone who was their TA in an earlier cohort only what they can still open", async () => {
  await submit("code", day(3));
  await ask("entry", "ASKED", day(5));
  const next = await db.cohort.create({ data: { name: `feed-later-${RUN}`, ...twoSemesters(`feed-later-${RUN}`) } });
  await db.section.create({ data: { ...inSemester(next.id), name: "Friday", slug: "friday", members: { create: { githubLogin: `frita-${RUN}`, userId: ids.frita!, role: "TA" } } } });
  try {
    expect(await short("frita")).toEqual(["code: turned-in"]);
    expect(await short("teacher")).toEqual(["entry: excuse-asked", "code: turned-in"]);
  } finally {
    await db.cohort.delete({ where: { id: next.id } });
  }
});

describe("after a fellow moves to the other section", () => {
  const move = async (to: string) => db.sectionMember.updateMany({ where: { userId: ids.ana! }, data: { sectionId: await sectionId(to) } });

  it("stays readable for both TAs, and the fellow keeps what was for the old section", async () => {
    const code = await submit("code", day(3));
    const only = await submit("friday-only", day(2));
    await db.shareFlag.create({ data: { submissionId: only, note: "Nice." } });
    await move("tuesday");
    try {
      for (const reader of ["tuta", "frita", "teacher"]) expect(await short(reader)).toEqual(["code: turned-in", "friday-only: turned-in"]);
      const own = (await feed("ana"))!.items;
      // Their week page doesn't have the old section's homework anymore, and they don't see its flag.
      expect(own.map(({ href, shared }) => [href, shared])).toEqual([["/homework/week/1/code", null], [`/homework/review/${only}`, null]]);
      const ana = await viewer("ana");
      // Their page about homework has it apart, and not what's for every section.
      expect(await loadFromBefore(db, ana.places[0]!, ids.ana!)).toEqual([{ id: only, week: 1, title: expect.any(String), submittedAt: day(2) }]);
      expect(await loadFromBefore(db, ana.places[0]!, ids.bo!)).toEqual([]);
      expect(await loadProblem(db, ana.places[0]!, ids.ana!, 1, "friday-only")).toBeNull();
      expect(await loadReviewedWork(db, ana, only, NOW)).not.toBeNull();
      expect(await loadReviewedWork(db, await viewer("frita"), code, NOW)).toMatchObject({ fellow: "ana", share: null });
    } finally {
      await move("friday");
    }
  });

  it("gives the old TA what a TA of any section reads, and has no link the fellow can't open", async () => {
    await submit("code", day(3));
    await ask("friday-only", "ASKED", day(2));
    await move("tuesday");
    try {
      expect((await feed("ana"))!.items.map(({ href }) => href)).toEqual(["/homework/week/1/code", null]);
      const forTheOldTa = async () => (await feed("frita"))!.items.map(({ href }) => href);
      expect(await forTheOldTa()).toEqual([expect.stringMatching(/^\/homework\/review\/\w+$/), "/homework/review?section=friday&week=1"]);
      await db.excuseRequest.deleteMany({ where: { userId: ids.ana! } });
      expect(await forTheOldTa()).toHaveLength(1);
    } finally {
      await move("friday");
    }
  });

  it("names the fellow's own homework for the chats in their browser, and nothing for anyone else", async () => {
    const logs = async (reader: string) => loadAgentLogs(db, await feed(reader), ids[reader]!, NOW);
    const own = (await logs("ana"))!;
    expect(own.userId).toBe(ids.ana);
    expect(own.homework.map(({ title }) => title).sort()).toEqual(["code", "design", "friday-only", "other"]);
    expect(own.homework.find(({ title }) => title === "code")).toMatchObject({ itemId: items.code!.id, week: 1, href: "/homework/week/1/code", type: "tables" });
    expect(own.entry).toEqual({ title: "entry", href: "/homework/week/1/entry" });
    for (const reader of ["bo", "cy", "frita", "tuta", "teacher", "staff", "partner"]) expect(await logs(reader), reader).toBeNull();
  });
});
