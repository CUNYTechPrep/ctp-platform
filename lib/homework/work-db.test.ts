// What a fellow sees and saves, against the local Postgres. Fixtures carry a
// per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AskRouter, RouterAnswer } from "../ai/classroom-router";
import { createNodeClient } from "../db-node";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import { fellowPlace, loadHomeworkViewer, reviewSections, type HomeworkPlace } from "./access";
import { TRIES_A_DAY } from "./ai-tries";
import { describeDrawing, DRAWINGS_A_DAY } from "./describe-drawing";
import { saveDraft, type DraftInput } from "./drafts";
import { NO_CLAIMS, type Claim, type Claims } from "./entry";
import { loadEntryWork } from "./entry-work";
import { loadHelpers, loadProblem, loadWeeks } from "./fellow";
import { HINTS_A_DAY, lockFellow, nextHint } from "./hints";
import { answerExcuse, askToBeExcused, takeBackExcuse } from "./excuses";
import { importProblems } from "./import";
import { loadOpenClaims, loadOwnEntry } from "./own-claims";
import { lockCohort } from "./long-write";
import { semestersToPublish, loadManagedItems, loadVersionPreview } from "./publishing";
import { LOGS_A_DAY, readLog } from "./read-log";
import { loadReviewedWork, loadSectionGrid } from "./review";
import type { FeedbackChange } from "../badges/evidence";
import { goesFor } from "../badges/badges";
import { giveFeedbackAsReviewer } from "../badges/feedback";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { countFlagged, flaggedSections, flagToShare, loadFlagged, sentAgainSections } from "./share";
import { saveSections, sectionsSchema } from "./sections";
import { sendClaim, sendClaimSchema, type SendClaimInput } from "./send-claim";
import { turnIn } from "./turn-in";
import { startOfDayInNewYork } from "./weeks";
import { inSemester, twoSemesters, nowTeaches, teaches } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the homework integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const COHORT = `work-${RUN}`;
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;

const WEEK_1 = new Date("2027-01-29T20:00:00Z");
const WEEK_2 = new Date("2027-02-05T20:00:00Z");
const BEFORE_DUE = new Date("2027-02-01T12:00:00Z");
const AFTER_DUE = new Date("2027-02-06T12:00:00Z");

let problems: ParsedProblem[] = [];
let cohortId = "";
const people: Record<string, { id: string; place: HomeworkPlace }> = {};

async function publishAll() {
  for (const { id } of await db.homeworkVersion.findMany({ where: { item: { cohortId }, publishedAt: null }, orderBy: [{ item: { week: "asc" } }, { item: { position: "asc" } }], select: { id: true } })) await publishVersion(db, id, null);
}
const itemId = async (slug: string) => (await db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug } })).id;
const newest = async (slug: string) => (await db.homeworkVersion.findFirst({ where: { item: { cohortId, slug }, publishedAt: { not: null } }, orderBy: { number: "desc" } }))?.id ?? "nothing published";
/** Saves from a page this person opened just now, unless the input says otherwise. */
/** An entry with everything it needs. */
const claimsOf = (text: string): Claims => {
  const claim: Claim = { text, link: "https://example.com/pull/7" };
  return { agents: claim, execution: claim, ownership: claim, collaboration: claim, kudos: { noOne: false, people: [{ who: "Sam", helpedWith: "reading the logs", now: "I check them first" }] } };
};
const save = async (who: string, slug: string, input: Partial<DraftInput> & Pick<DraftInput, "expectedUpdatedAt">, now = BEFORE_DUE) =>
  saveDraft(db, { place: people[who]!.place, userId: people[who]!.id, itemId: await itemId(slug), input: { openedBy: people[who]!.id, versionId: await newest(slug), ...input }, now });
const viewerOf = async (who: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { email: `${who}-${RUN}@ctp-test.example` } }));
const saved = async (...args: Parameters<typeof save>) => {
  const result = await save(...args);
  if (!result.ok) throw new Error(result.reason);
  return result.updatedAt.toISOString();
};
const hint = async (who: string, slug: string, now = BEFORE_DUE) => nextHint(db, { place: people[who]!.place, userId: people[who]!.id, itemId: await itemId(slug), now, ask: true });
const submit = async (who: string, slug: string, expectedUpdatedAt: string | null, now = BEFORE_DUE, page: { saveId?: string; versionId?: string; openedBy?: string; lateIsFine?: boolean } = {}) =>
  turnIn(db, { place: people[who]!.place, userId: people[who]!.id, itemId: await itemId(slug), expectedUpdatedAt, versionId: await newest(slug), openedBy: people[who]!.id, lateIsFine: true, now, ...page });
const records = async (targetId: string, prefix: string) => db.auditLog.findMany({ where: { targetId, action: { startsWith: prefix } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { action: true, actor: { select: { name: true } }, metadata: true } });
const later = (ms: number) => new Date(BEFORE_DUE.getTime() + ms);
const problem = (who: string, slug: string, week = 1) => loadProblem(db, people[who]!.place, people[who]!.id, week, slug);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const classes = [WEEK_1, WEEK_2].map((date, index) => ({ week: index + 1, startsAt: date.toISOString() }));
  await saveSections(
    db,
    sectionsSchema.parse({
      cohort: COHORT,
      sections: [
        { name: "Friday", slug: "friday", classes, members: [{ github: `ana-${RUN}`, role: "FELLOW" }, { github: `bo-${RUN}`, role: "FELLOW" }] },
        { name: "Tuesday", slug: "tuesday", classes, members: [{ github: `cy-${RUN}`, role: "FELLOW" }, { github: `new-${RUN}`, role: "FELLOW" }, { github: `ta-${RUN}`, role: "TA" }, { github: `teacher-${RUN}`, role: "INSTRUCTOR" }] },
      ],
    }),
  );
  for (const name of ["ana", "bo", "cy"]) {
    const user = await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}` } });
    people[name] = { id: user.id, place: fellowPlace(await loadHomeworkViewer(db, user))! };
  }
  for (const name of ["ta", "teacher"] as const) await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}`, ...teaches(name === "ta" ? "TA" : "INSTRUCTOR") } });
  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).filter(({ folder }) => !folder.endsWith("-tour")).map(({ folder, files }) => ({ folder: folder.replace("spring-2027", COHORT), files })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  // The two about projects have tests of their own in lib/pitches.
  problems = parsed.problems.filter(({ slug }) => slug !== "your-idea" && slug !== "project-pitches").map((item) => (item.slug === "library-hold" ? { ...item, sectionSlug: "tuesday" } : item));
  await importProblems(db, problems);
  await publishAll();
});

beforeEach(async () => {
  await db.auditLog.deleteMany({ where: { targetId: { in: Object.values(people).map(({ id }) => id) } } });
  await db.excuseRequest.deleteMany({ where: { item: { cohortId } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
});

afterAll(async () => {
  const items = await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } });
  await db.auditLog.deleteMany({ where: { targetId: { in: items.map(({ id }) => id) } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

describe("loadWeeks", () => {
  it("lists what is out for that section, with this fellow's progress", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python" });
    const [first, second] = await loadWeeks(db, people.ana!.place, people.ana!.id, BEFORE_DUE);
    expect(first).toMatchObject({ week: 1, due: WEEK_2, current: true });
    expect(first!.items.map(({ slug, progress }) => [slug, progress])).toEqual([["longest-name", "started"], ["thirsty-plants", "not-started"], ["self-advocacy-1", "not-started"], ["tidy-notes", "not-started"]]);
    expect(second).toMatchObject({ week: 2, due: null, current: false });

    const [tuesday] = await loadWeeks(db, people.cy!.place, people.cy!.id, BEFORE_DUE);
    expect(tuesday!.items.map(({ slug, progress }) => [slug, progress])).toEqual([["longest-name", "not-started"], ["thirsty-plants", "not-started"], ["library-hold", "not-started"], ["self-advocacy-1", "not-started"], ["tidy-notes", "not-started"]]);
  });

  it("marks work that was turned in after it was due", async () => {
    for (const [who, submittedAt] of [["ana", BEFORE_DUE], ["bo", AFTER_DUE]] as const) {
      await save(who, "longest-name", { expectedUpdatedAt: null });
      await db.submission.updateMany({ where: { userId: people[who]!.id }, data: { status: "SUBMITTED", submittedAt } });
    }
    const progress = async (who: string) => (await loadWeeks(db, people[who]!.place, people[who]!.id, AFTER_DUE))[0]!.items[0]!.progress;
    expect([await progress("ana"), await progress("bo")]).toEqual(["turned-in", "turned-in-late"]);
  });
});

describe("loadProblem", () => {
  it("has everything the page needs, and nothing that is staff only", async () => {
    const loaded = await problem("ana", "longest-name");
    expect(loaded).toMatchObject({ kind: "CODE", work: null, code: { language: "typescript", tests: { function: { python: "longest_name" }, params: ["names"] } } });
    expect(loaded!.code!.tests.tests[2]).toEqual({ name: "Nobody is coming", note: undefined, input: { names: [] }, expected: null });
    const source = problems.find(({ slug }) => slug === "longest-name")!;
    const sent = JSON.stringify(loaded);
    for (const secret of [...source.hints.flatMap(({ note, writtenHint }) => [note, writtenHint]), "neverSay"]) expect(sent).not.toContain(secret);
  });

  it("finds nothing in another week, another section or a draft", async () => {
    expect(await problem("ana", "longest-name", 2)).toBeNull();
    expect(await problem("ana", "library-hold")).toBeNull();
    expect(await problem("cy", "library-hold")).not.toBeNull();
    await importProblems(db, [{ ...problems[0]!, slug: "not-out-yet", position: 8 }]);
    expect(await problem("ana", "not-out-yet")).toBeNull();
    expect(await save("ana", "not-out-yet", { expectedUpdatedAt: null })).toEqual({ ok: false, reason: "missing" });
    await db.homeworkItem.delete({ where: { id: await itemId("not-out-yet") } });
  });

  it("starts in the language they used last", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python" });
    expect((await problem("ana", "thirsty-plants"))!.code!.language).toBe("python");
    expect((await problem("bo", "thirsty-plants"))!.code!.language).toBe("typescript");
  });

  it("keeps the version someone started with after a new one is published", async () => {
    await save("ana", "thirsty-plants", { expectedUpdatedAt: null });
    await importProblems(db, [{ ...problems.find(({ slug }) => slug === "thirsty-plants")!, title: "Water me" }]);
    await publishAll();
    expect((await problem("ana", "thirsty-plants"))!.title).toBe("Which plants are thirsty?");
    expect((await problem("bo", "thirsty-plants"))!.title).toBe("Water me");
    expect((await loadWeeks(db, people.ana!.place, people.ana!.id, BEFORE_DUE))[0]!.items[1]!.title).toBe("Which plants are thirsty?");
  });
});

describe("saveDraft", () => {
  it("keeps a draft for each language", async () => {
    const first = await save("ana", "longest-name", { expectedUpdatedAt: null, language: "typescript", code: { typescript: "ts" } });
    if (!first.ok) throw new Error(first.reason);
    await save("ana", "longest-name", { expectedUpdatedAt: first.updatedAt.toISOString(), language: "python", code: { python: "py" } }, new Date(BEFORE_DUE.getTime() + 1));
    expect(await problem("ana", "longest-name")).toMatchObject({ code: { language: "python" }, work: { status: "DRAFT", drafts: { typescript: "ts", python: "py" } } });
  });

  it("refuses a tab that is behind, and two first saves at once", async () => {
    const results = await Promise.all([1, 2].map(() => save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "a" } })));
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "b" } })).toEqual({ ok: false, reason: "stale" });
    expect((await problem("ana", "longest-name"))!.work!.drafts).toEqual({ python: "a" });
  });

  it("starts the work on the version the page showed, even when a newer one came out first", async () => {
    const shown = await newest("thirsty-plants");
    await importProblems(db, [{ ...problems.find(({ slug }) => slug === "thirsty-plants")!, title: "Water me soon" }]);
    const draft = await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug: "thirsty-plants" }, publishedAt: null } });
    expect(await save("ana", "thirsty-plants", { expectedUpdatedAt: null, versionId: draft.id })).toEqual({ ok: false, reason: "missing" });
    await publishAll();
    expect(await save("ana", "thirsty-plants", { expectedUpdatedAt: null, versionId: await newest("longest-name") })).toEqual({ ok: false, reason: "missing" });
    expect(await save("ana", "thirsty-plants", { expectedUpdatedAt: null, versionId: shown })).toMatchObject({ ok: true });
    expect((await problem("ana", "thirsty-plants"))!.versionId).toBe(shown);
  });

  it("refuses a page that someone else opened", async () => {
    expect(await save("bo", "longest-name", { expectedUpdatedAt: null, openedBy: people.ana!.id, code: { python: "ana's" } })).toEqual({ ok: false, reason: "not-theirs" });
    expect((await problem("bo", "longest-name"))!.work).toBeNull();
  });

  it("gives every save its own date, so a tab behind by no time at all is still refused", async () => {
    const first = await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "a" } });
    if (!first.ok) throw new Error(first.reason);
    const expectedUpdatedAt = first.updatedAt.toISOString();
    expect(await save("ana", "longest-name", { expectedUpdatedAt, code: { python: "ab" } })).toMatchObject({ ok: true });
    expect(await save("ana", "longest-name", { expectedUpdatedAt, code: { python: "other tab" } })).toEqual({ ok: false, reason: "stale" });
  });

  it("knows its own save when the answer got lost, and still refuses another tab's", async () => {
    // Saved, and the answer never got back to the page.
    await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "a" }, saveId: "page.1" });
    const again = await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "ab" }, saveId: "page.40" });
    if (!again.ok) throw new Error(again.reason);
    expect((await problem("ana", "longest-name"))!.work!.drafts).toEqual({ python: "ab" });

    // An earlier try that took the long way round doesn't undo the later one.
    expect(await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "a" }, saveId: "page.2" })).toEqual({ ok: false, reason: "stale" });
    expect((await problem("ana", "longest-name"))!.work!.drafts).toEqual({ python: "ab" });

    await save("ana", "longest-name", { expectedUpdatedAt: again.updatedAt.toISOString(), code: { python: "other tab" }, saveId: "other.1" });
    expect(await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "abc" }, saveId: "page.41" })).toEqual({ ok: false, reason: "stale" });
  });

  it("lets turned-in work change until it's due, and not after", async () => {
    const first = await save("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    if (!first.ok) throw new Error(first.reason);
    await db.submission.updateMany({ where: { userId: people.cy!.id }, data: { status: "SUBMITTED", submittedAt: BEFORE_DUE, updatedAt: first.updatedAt } });
    const second = await save("cy", "library-hold", { expectedUpdatedAt: first.updatedAt.toISOString(), body: "two" }, new Date(BEFORE_DUE.getTime() + 1));
    if (!second.ok) throw new Error(second.reason);
    expect(await save("cy", "library-hold", { expectedUpdatedAt: second.updatedAt.toISOString(), body: "three" }, WEEK_2)).toEqual({ ok: false, reason: "closed" });
    expect(await problem("cy", "library-hold")).toMatchObject({ work: { status: "SUBMITTED", body: "two" } });
  });

  it("still saves work that isn't turned in after it was due", async () => {
    expect(await save("ana", "longest-name", { expectedUpdatedAt: null, code: { python: "late" } }, AFTER_DUE)).toMatchObject({ ok: true });
  });

  it("leaves the wrong kind of answer out", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, body: "words" });
    expect((await problem("ana", "longest-name"))!.work!.body).toBe("");
  });
});

describe("a design answer", () => {
  const table = (id: string, columns: string[] = [], x = 0) => ({ id, position: { x, y: 0 }, data: { label: id, kind: "table" as const, columns } });
  const drawn = (nodes = [table("pets", ["id"])], explanation = "One row for each pet.") => ({ title: "Cards", diagram: { nodes, edges: [] }, explanation });

  it("comes back in order, and a save replaces what was there", async () => {
    const at = await saved("ana", "vet-office", { expectedUpdatedAt: null, answers: [drawn(), { ...drawn(), title: "Second" }] });
    expect((await problem("ana", "vet-office", 2))!.work!.answers.map(({ title }) => title)).toEqual(["Cards", "Second"]);
    await saved("ana", "vet-office", { expectedUpdatedAt: at, answers: [{ ...drawn(), title: "Only" }] }, later(1));
    expect((await problem("ana", "vet-office", 2))!.work!.answers).toEqual([{ title: "Only", explanation: drawn().explanation, diagram: { ...drawn().diagram, type: "tables" } }]);
  });

  it("can have a diagram of the other type, which keeps it", async () => {
    const server = { id: "a", position: { x: 0, y: 0 }, data: { label: "server", kind: "server" as const } };
    const system = { title: "Another way", explanation: "", diagram: { type: "system" as const, nodes: [server], edges: [] } };
    await saved("ana", "vet-office", { expectedUpdatedAt: null, answers: [drawn(), system] });
    expect((await problem("ana", "vet-office", 2))!.work!.answers.map(({ diagram }) => diagram.type)).toEqual(["tables", "system"]);
  });

  it("takes only the pieces this exercise has, and only where one is drawn", async () => {
    const box = { id: "a", position: { x: 0, y: 0 }, data: { label: "a", kind: "server" as const } };
    const answers = [{ ...drawn(), diagram: { nodes: [box], edges: [] } }];
    expect(await save("ana", "vet-office", { expectedUpdatedAt: null, answers })).toEqual({ ok: false, reason: "wrong-kind" });
    // A page from before this exercise was drawn.
    expect(await save("ana", "vet-office", { expectedUpdatedAt: null, body: "words" })).toEqual({ ok: false, reason: "wrong-kind" });
    await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "words", answers: [drawn()] });
    expect((await problem("cy", "library-hold"))!.work!.answers).toEqual([]);
  });

  it("opens the next hint for a new column, and not for moving a box", async () => {
    let at = await saved("ana", "vet-office", { expectedUpdatedAt: null, answers: [drawn()] });
    expect((await hint("ana", "vet-office"))!.hints).toHaveLength(1);
    at = await saved("ana", "vet-office", { expectedUpdatedAt: at, answers: [drawn([table("pets", ["id"], 300)])] }, later(1));
    expect(await hint("ana", "vet-office")).toMatchObject({ hints: [{ tier: 1 }], block: "locked" });
    await saved("ana", "vet-office", { expectedUpdatedAt: at, answers: [drawn([table("pets", ["id", "name"], 300)])] }, later(2));
    expect((await hint("ana", "vet-office"))!.hints).toHaveLength(2);
  });

  it("needs a drawing and some words to be turned in, and a TA reads both", async () => {
    let at = await saved("cy", "vet-office", { expectedUpdatedAt: null, answers: [drawn([], "")] });
    expect(await submit("cy", "vet-office", at)).toEqual({ ok: false, reason: "empty" });
    at = await saved("cy", "vet-office", { expectedUpdatedAt: at, answers: [drawn(undefined, " ")] }, later(1));
    expect(await submit("cy", "vet-office", at)).toMatchObject({ ok: false, reason: "unfinished", message: expect.stringContaining("Write what your diagram shows") });
    at = await saved("cy", "vet-office", { expectedUpdatedAt: at, answers: [drawn()] }, later(2));
    expect(await submit("cy", "vet-office", at)).toMatchObject({ ok: true });
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id } });
    expect(await loadReviewedWork(db, await viewerOf("ta"), id, BEFORE_DUE)).toMatchObject({ drawn: true, answers: [drawn()] });
  });
});

describe("nextHint", () => {
  it("gives the four written hints in order, one for each change", async () => {
    expect(await hint("cy", "library-hold")).toEqual({ hints: [], block: "empty" });
    const written = problems.find(({ slug }) => slug === "library-hold")!.hints.map(({ writtenHint }) => writtenHint);
    let at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "try 0" });
    for (let tier = 1; tier <= 4; tier += 1) {
      const state = await hint("cy", "library-hold");
      expect(state!.hints.map(({ text }) => text)).toEqual(written.slice(0, tier));
      expect(state!.block).toBe(tier === 4 ? "done" : "locked");
      expect((await hint("cy", "library-hold"))!.hints).toHaveLength(tier);
      at = await saved("cy", "library-hold", { expectedUpdatedAt: at, body: `try ${tier}` }, later(tier));
    }
    expect(await hint("cy", "library-hold")).toMatchObject({ block: "done" });
  });

  it("saves what Haiku wrote, with its tokens", async () => {
    await save("ana", "vet-office", { expectedUpdatedAt: null, answers: [{ title: "", diagram: { nodes: [{ id: "a", position: { x: 0, y: 0 }, data: { label: "cards", kind: "table", columns: ["pet"] } }], edges: [] }, explanation: "" }] });
    const asked: string[] = [];
    const router: AskRouter = async ({ messages }) => {
      asked.push(messages.at(-1)!.content);
      return { ok: true, json: { hint: "Who does each card belong to?" }, tokensIn: 300, tokensOut: 20 };
    };
    const state = await nextHint(db, { place: people.ana!.place, userId: people.ana!.id, itemId: await itemId("vet-office"), now: BEFORE_DUE, ask: true, router });
    expect(state).toMatchObject({ hints: [{ tier: 1, text: "Who does each card belong to?" }] });
    expect(asked).toEqual([expect.stringContaining("Table cards: pet")]);
    expect(await db.hint.findFirst({ where: { submission: { userId: people.ana!.id } } })).toMatchObject({ source: "HAIKU", tokensIn: 300, tokensOut: 20 });
  });

  it("asks Haiku once for two quick clicks, and not at all past the daily limit", async () => {
    for (const slug of ["longest-name", "thirsty-plants"]) await save("ana", slug, { expectedUpdatedAt: null, language: "python", code: { python: "x = 1" } });
    let calls = 0;
    const router: AskRouter = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { ok: true, json: { hint: "Which one is first?" }, tokensIn: 1, tokensOut: 1 };
    };
    const askFor = async (slug: string) => nextHint(db, { place: people.ana!.place, userId: people.ana!.id, itemId: await itemId(slug), now: BEFORE_DUE, ask: true, router });
    const texts = (await Promise.all([askFor("longest-name"), askFor("longest-name")])).map((state) => state!.hints.map(({ text }) => text));
    const written = problems.find(({ slug }) => slug === "longest-name")!.hints[0]!.writtenHint;
    expect(texts.flat().sort()).toEqual(["Which one is first?", written].sort());
    expect(calls).toBe(1);
    expect((await askFor("longest-name"))!.hints).toEqual([{ tier: 1, text: "Which one is first?" }]);

    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.ana!.id, item: { slug: "longest-name" } } });
    await db.hint.createMany({ data: Array.from({ length: HINTS_A_DAY }, (_, index) => ({ submissionId: id, tier: index + 5, text: "t", source: "WRITTEN" as const, workHash: "h", createdAt: BEFORE_DUE })) });
    expect(await askFor("thirsty-plants")).toEqual({ hints: [], block: "limit" });
    expect(calls).toBe(1);
  });

  it("gives one hint for two quick clicks", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "longest = names[0]" } });
    const states = await Promise.all([hint("ana", "longest-name"), hint("ana", "longest-name")]);
    expect(states.map((state) => state!.hints.length)).toEqual([1, 1]);
    expect(await db.hint.count({ where: { submission: { userId: people.ana!.id } } })).toBe(1);
  });

  it("stops at the daily limit, and starts again after midnight in New York", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "longest = names[0]" } });
    await save("ana", "thirsty-plants", { expectedUpdatedAt: null, language: "python", code: { python: "return True" } });
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.ana!.id, item: { slug: "thirsty-plants" } } });
    await db.hint.createMany({ data: Array.from({ length: HINTS_A_DAY }, (_, index) => ({ submissionId: id, tier: index + 1, text: "t", source: "WRITTEN" as const, workHash: "h", createdAt: BEFORE_DUE })) });
    expect(await hint("ana", "longest-name")).toEqual({ hints: [], block: "limit" });
    expect((await hint("ana", "longest-name", later(24 * 60 * 60 * 1000)))!.hints).toHaveLength(1);
  });

  it("gives the last one of the day once, when two problems ask at the same moment", async () => {
    for (const slug of ["longest-name", "thirsty-plants", "coat-check"]) await save("ana", slug, { expectedUpdatedAt: null, language: "python", code: { python: "x = 1" } });
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.ana!.id, item: { slug: "coat-check" } } });
    await db.hint.createMany({ data: Array.from({ length: HINTS_A_DAY - 1 }, (_, index) => ({ submissionId: id, tier: index + 1, text: "t", source: "WRITTEN" as const, workHash: "h", createdAt: BEFORE_DUE })) });
    const states = await Promise.all([hint("ana", "longest-name"), hint("ana", "thirsty-plants")]);
    expect(states.map((state) => state!.hints.length).sort()).toEqual([0, 1]);
    expect(states.find((state) => state!.hints.length === 0)).toEqual({ hints: [], block: "limit" });
  });

  it("has nothing for another section", async () => expect(await hint("ana", "library-hold")).toBeNull());
});

describe("turnIn", () => {
  it("needs something of their own", async () => {
    expect(await submit("cy", "library-hold", null)).toEqual({ ok: false, reason: "empty" });
    const at = await saved("ana", "longest-name", { expectedUpdatedAt: null, language: "python" });
    expect(await submit("ana", "longest-name", at)).toEqual({ ok: false, reason: "empty" });
  });

  it("keeps the first date, and lets the work change until it's due", async () => {
    const at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    const first = await submit("cy", "library-hold", at, later(1));
    if (!first.ok) throw new Error(first.reason);
    expect(first.late).toBe(false);
    const next = await saved("cy", "library-hold", { expectedUpdatedAt: first.updatedAt.toISOString(), body: "two" }, later(2));
    expect(await submit("cy", "library-hold", next, later(3))).toMatchObject({ ok: true });
    expect(await problem("cy", "library-hold")).toMatchObject({ work: { status: "SUBMITTED", body: "two", submittedAt: later(1) } });
    expect(await hint("cy", "library-hold", AFTER_DUE)).toMatchObject({ block: "closed" });
  });

  it("takes late work, marks it, and then closes it", async () => {
    const at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    // The page was opened before the due date and never said that this would be late.
    expect(await submit("cy", "library-hold", at, AFTER_DUE, { lateIsFine: false })).toEqual({ ok: false, reason: "past-due" });
    const result = await submit("cy", "library-hold", at, AFTER_DUE);
    if (!result.ok) throw new Error(result.reason);
    expect(result.late).toBe(true);
    expect(await save("cy", "library-hold", { expectedUpdatedAt: result.updatedAt.toISOString(), body: "two" }, AFTER_DUE)).toEqual({ ok: false, reason: "closed" });
    expect(await submit("cy", "library-hold", result.updatedAt.toISOString(), AFTER_DUE)).toEqual({ ok: false, reason: "closed" });
  });

  it("refuses a tab that is behind", async () => {
    await save("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    expect(await submit("cy", "library-hold", null)).toEqual({ ok: false, reason: "stale" });
  });

  it("knows the page's own turn-in when the answer got lost", async () => {
    const at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    await submit("cy", "library-hold", at, BEFORE_DUE, { saveId: "page.1" });
    expect(await submit("cy", "library-hold", at, BEFORE_DUE, { saveId: "page.2" })).toMatchObject({ ok: true });
    expect(await submit("cy", "library-hold", at, BEFORE_DUE, { saveId: "other.1" })).toEqual({ ok: false, reason: "stale" });
    await saved("cy", "library-hold", { expectedUpdatedAt: at, body: "two", saveId: "page.3" });
    expect(await problem("cy", "library-hold")).toMatchObject({ work: { status: "SUBMITTED", body: "two" } });
  });

  it("ticks something off on the version the page showed, and only for who opened it", async () => {
    const id = await itemId("library-hold");
    const shown = await newest("library-hold");
    await db.homeworkItem.update({ where: { id }, data: { kind: "TICK" } });
    await importProblems(db, [{ ...problems.find(({ slug }) => slug === "library-hold")!, kind: "TICK", title: "Read about holds" }]);
    await publishAll();
    expect(await submit("cy", "library-hold", null, BEFORE_DUE, { versionId: shown, openedBy: people.ana!.id })).toEqual({ ok: false, reason: "not-theirs" });
    expect(await submit("cy", "library-hold", null, AFTER_DUE, { versionId: shown, lateIsFine: false })).toEqual({ ok: false, reason: "past-due" });
    expect(await submit("cy", "library-hold", null, BEFORE_DUE, { versionId: shown })).toMatchObject({ ok: true });
    expect((await problem("cy", "library-hold"))!.versionId).toBe(shown);
    await db.homeworkItem.update({ where: { id }, data: { kind: "WRITING" } });
  });
});

describe("the section grid", () => {
  it("has a row for every fellow, signed in or not, with cells in the columns' order", async () => {
    const at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    await submit("cy", "library-hold", at);
    await save("cy", "longest-name", { expectedUpdatedAt: null, language: "python" });
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python" });
    const [tuesday] = await reviewSections(db, await viewerOf("ta"));

    const grid = await loadSectionGrid(db, tuesday!, 1, BEFORE_DUE);
    expect(grid.weeks).toEqual([1, 2]);
    expect(grid.columns.map(({ sheetHeading }) => sheetHeading)).toEqual(["W1 Problem 1: The longest name on the list", expect.stringContaining("W1 Problem 2"), "W1 Exercise: Holding a library book", "W1 Self-advocacy", "W1 Interview Prep Task: Notes that go missing"]);
    expect(grid.columns[0]!.due).toEqual(WEEK_2);
    expect(grid.rows.map(({ name, signedIn, settled, cells }) => [name, signedIn, settled, cells.map(({ progress }) => progress)])).toEqual([
      ["cy", true, 1, ["started", "not-started", "turned-in", "not-started", "not-started"]],
      [`new-${RUN}`, false, 0, ["not-started", "not-started", "not-started", "not-started", "not-started"]],
    ]);
    expect((await loadSectionGrid(db, tuesday!, null, BEFORE_DUE)).columns.map(({ week }) => week)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
  });

  it("opens on this week, and only every week together has no week", async () => {
    const [tuesday] = await reviewSections(db, await viewerOf("ta"));
    const shown = async (wanted: number | "this" | null, now: Date) => {
      const { week, columns } = await loadSectionGrid(db, tuesday!, wanted, now);
      return [week, [...new Set(columns.map((column) => column.week))]];
    };
    expect(await shown("this", BEFORE_DUE)).toEqual([1, [1]]);
    expect(await shown("this", AFTER_DUE)).toEqual([2, [2]]);
    expect(await shown(null, AFTER_DUE)).toEqual([null, [1, 2]]);
    // With no homework out for this week, it's the last one that has some.
    const second = await db.homeworkItem.findMany({ where: { cohortId, week: 2 }, select: { id: true } });
    const move = (from: { id: { in: string[] } }, week: number) => db.homeworkItem.updateMany({ where: from, data: { week } });
    const those = { id: { in: second.map(({ id }) => id) } };
    await move(those, 3);
    try {
      expect(await shown("this", AFTER_DUE)).toEqual([1, [1]]);
    } finally {
      await move(those, 2);
    }
  });

  it("shows how far the feedback on an entry is, only to whoever may give it", async () => {
    const at = await saved("cy", "self-advocacy-1", { expectedUpdatedAt: null, claims: claimsOf("I fixed it.") });
    const reader = await viewerOf("ta");
    const [tuesday] = await reviewSections(db, reader);
    const standing = async (viewer: Parameters<typeof loadSectionGrid>[4] = reader) => (await loadSectionGrid(db, tuesday!, 1, BEFORE_DUE, viewer)).rows.flatMap(({ cells }) => cells.flatMap(({ feedback }) => feedback ?? []));
    expect(await standing()).toEqual([]);
    await submit("cy", "self-advocacy-1", at);
    expect(await standing()).toEqual([{ is: "none" }]);

    const entry = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, itemId: await itemId("self-advocacy-1") } });
    const { words } = (await loadReviewedWork(db, reader, entry.id, BEFORE_DUE))!.feedback!.agents;
    expect(await giveFeedbackAsReviewer(db, reader, { submissionId: entry.id, part: "agents", says: "accepted", note: "", seen: { words, at: null, goesFor: 2 } }, BEFORE_DUE)).toEqual({ ok: true });
    expect(await standing()).toEqual([{ is: "given", accepted: 1, of: 4 }]);
    // The same people as on the entry's own page: not another section's TA, not the fellow, and nobody we don't know.
    const elsewhere = { ...reader, places: reader.places.map((place) => ({ ...place, sectionId: people.ana!.place.sectionId })) };
    expect((await loadReviewedWork(db, elsewhere, entry.id, BEFORE_DUE))!.feedback).toBeNull();
    for (const viewer of [elsewhere, { ...reader, userId: people.cy!.id }, await viewerOf("cy"), null]) expect(await standing(viewer)).toEqual([]);

    await saved("cy", "self-advocacy-1", { expectedUpdatedAt: entry.updatedAt.toISOString(), claims: claimsOf("I fixed it twice.") });
    expect(await standing()).toEqual([{ is: "changed" }]);
  });

  it("knows that no one helped twice in a row, whichever week is open", async () => {
    const alone = { ...claimsOf("It went well."), kudos: { noOne: true, people: [] } };
    for (const slug of ["self-advocacy-1", "self-advocacy-2"]) await submit("cy", slug, await saved("cy", slug, { expectedUpdatedAt: null, claims: alone }));
    const [tuesday] = await reviewSections(db, await viewerOf("ta"));
    for (const week of [null, 1, 2]) expect((await loadSectionGrid(db, tuesday!, week, BEFORE_DUE)).rows.map(({ noOneTwice }) => noOneTwice)).toEqual([true, false]);
  });
});

describe("going from one fellow's work to the next", () => {
  const near = async (who: string, id: string) => {
    const work = (await loadReviewedWork(db, await viewerOf(who), id, BEFORE_DUE))!;
    return [work.previous?.name ?? null, work.next?.name ?? null];
  };
  const idOf = async (who: string, slug: string) => (await db.submission.findFirstOrThrow({ where: { userId: people[who]!.id, itemId: await itemId(slug) } })).id;

  it("goes by name through the section, past whoever has nothing to read", async () => {
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python" });
    expect(await near("ta", await idOf("ana", "longest-name"))).toEqual([null, null]);
    await save("bo", "longest-name", { expectedUpdatedAt: null, language: "python" });
    // Somebody in another section isn't on the way.
    await save("cy", "longest-name", { expectedUpdatedAt: null, language: "python" });
    await save("cy", "thirsty-plants", { expectedUpdatedAt: null, language: "python" });
    const [ana, bo, cy] = [await idOf("ana", "longest-name"), await idOf("bo", "longest-name"), await idOf("cy", "longest-name")];
    for (const who of ["ta", "teacher"]) expect([await near(who, ana), await near(who, bo), await near(who, cy)]).toEqual([[null, "bo"], ["ana", null], [null, null]]);
    // The fellow reads only their own, so nobody else's name is there.
    expect(await near("ana", ana)).toEqual([null, null]);
  });

  it("leaves out someone who was dropped", async () => {
    for (const who of ["ana", "bo"]) await save(who, "longest-name", { expectedUpdatedAt: null, language: "python" });
    const { id } = await db.cohortMembership.create({ data: { cohortId, userId: people.bo!.id, role: "FELLOW", droppedAt: BEFORE_DUE } });
    try {
      expect(await near("ta", await idOf("ana", "longest-name"))).toEqual([null, null]);
    } finally {
      await db.cohortMembership.delete({ where: { id } });
    }
  });

  it("leaves out a draft of Part 2 while its Part 1 isn't in, like the grid", async () => {
    const id = await itemId("tidy-notes");
    for (const who of ["ana", "bo"]) await db.submission.create({ data: { userId: people[who]!.id, itemId: id, versionId: await newest("tidy-notes") } });
    await db.homeworkItem.update({ where: { id }, data: { opensAfterId: await itemId("longest-name") } });
    try {
      await submit("ana", "longest-name", await saved("ana", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "x = 1" } }));
      expect(await near("ta", await idOf("ana", "tidy-notes"))).toEqual([null, null]);
      await submit("bo", "longest-name", await saved("bo", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "x = 1" } }));
      expect(await near("ta", await idOf("ana", "tidy-notes"))).toEqual([null, "bo"]);
    } finally {
      await db.homeworkItem.update({ where: { id }, data: { opensAfterId: null } });
    }
  });
});

describe("after a fellow moves to the other section", () => {
  const move = (who: string, from: string, to: string) =>
    db.section.findFirstOrThrow({ where: { cohortId, slug: to } }).then(({ id }) => db.sectionMember.updateMany({ where: { githubLogin: `${who}-${RUN}`, section: { cohortId, slug: from } }, data: { sectionId: id } }));
  const theirs = async (who: string, week: number | null = 1, now = BEFORE_DUE) => {
    const [section] = await reviewSections(db, await viewerOf("ta"));
    const grid = await loadSectionGrid(db, section!, week, now);
    const row = grid.rows.find(({ name }) => name === who);
    return { row, excuses: grid.excuses.map(({ id }) => id), progress: row?.cells.map(({ progress }) => progress) };
  };

  it("keeps what they did for the old section with its TA, who only reads the rest", async () => {
    await submit("cy", "library-hold", await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" }));
    await submit("cy", "longest-name", await saved("cy", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "x = 1" } }));
    const idOf = async (slug: string) => (await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, itemId: await itemId(slug) } })).id;
    const [only, shared] = [await idOf("library-hold"), await idOf("longest-name")];
    const ta = await viewerOf("ta");
    await move("cy", "tuesday", "friday");
    try {
      // Read against Tuesday's dates, with a link back to Tuesday's grid.
      expect(await loadReviewedWork(db, ta, only, BEFORE_DUE)).toMatchObject({ fellow: "cy", sectionSlug: "tuesday", due: WEEK_2 });
      expect(await loadReviewedWork(db, ta, shared, BEFORE_DUE)).toMatchObject({ fellow: "cy", share: null });
      expect(await theirs("cy", 1, AFTER_DUE)).toMatchObject({ row: { left: true, signedIn: true, settled: 1, open: 1, pastDue: 0 }, progress: [null, null, "turned-in", null, null] });
      // Nothing of theirs in that week.
      expect((await theirs("cy", 2)).row).toBeUndefined();

      expect(await flagToShare(db, ta, only, "Nice.")).toBe("saved");
      expect(await flagToShare(db, ta, shared, "Nice.")).toBe("missing");
      const [section] = await reviewSections(db, ta);
      expect((await loadFlagged(db, section!, null)).map(({ submissionId, left }) => [submissionId, left])).toEqual([[only, true]]);
      expect(await loadReviewedWork(db, ta, only, BEFORE_DUE)).toMatchObject({ share: { note: "Nice.", left: true } });
    } finally {
      await move("cy", "friday", "tuesday");
    }
  });

  it("lets the old section's TA answer an excuse for it, and drops a draft", async () => {
    await save("cy", "library-hold", { expectedUpdatedAt: null, body: "half" });
    const ask = async (slug: string) => db.excuseRequest.create({ data: { itemId: await itemId(slug), userId: people.cy!.id, reason: "I was sick.", askedAt: BEFORE_DUE } });
    await move("cy", "tuesday", "friday");
    try {
      expect((await theirs("cy")).row).toBeUndefined();
      const [only, shared] = [await ask("library-hold"), await ask("longest-name")];
      expect(await theirs("cy")).toMatchObject({ excuses: [only.id], progress: [null, null, "excuse-asked", null, null] });
      const answer = async (id: string, approve = true) => answerExcuse(db, await viewerOf("ta"), id, { approve, askedAt: BEFORE_DUE }, BEFORE_DUE);
      // After a no there's nothing for them to do here, so nothing is late, and the TA can still change it.
      expect(await answer(only.id, false)).toBe("answered");
      expect(await theirs("cy", 1, AFTER_DUE)).toEqual({ row: undefined, excuses: [only.id], progress: undefined });
      expect([await answer(only.id), await answer(shared.id)]).toEqual(["answered", "missing"]);
      expect((await theirs("cy")).progress).toEqual([null, null, "excused", null, null]);
    } finally {
      await move("cy", "friday", "tuesday");
    }
  });
});

describe("the weekly entry", () => {
  it("is turned in with a claim for each dimension, and nothing less", async () => {
    const claims = claimsOf("I found a bug before it went out.");
    let at = await saved("cy", "self-advocacy-1", { expectedUpdatedAt: null, claims: { ...claims, ownership: NO_CLAIMS.ownership } });
    expect(await submit("cy", "self-advocacy-1", at)).toMatchObject({ ok: false, reason: "unfinished", message: expect.stringContaining("Ownership") });
    at = await saved("cy", "self-advocacy-1", { expectedUpdatedAt: at, claims: { ...claims, execution: { ...claims.execution, link: "javascript:alert(1)" } } });
    expect(await submit("cy", "self-advocacy-1", at)).toMatchObject({ ok: false, reason: "unfinished" });
    at = await saved("cy", "self-advocacy-1", { expectedUpdatedAt: at, claims });
    expect(await submit("cy", "self-advocacy-1", at)).toMatchObject({ ok: true });
    expect((await problem("cy", "self-advocacy-1"))!.work!.claims).toEqual(claims);
    expect(await save("cy", "self-advocacy-1", { expectedUpdatedAt: at, body: "From an old page." })).toMatchObject({ ok: false });
  });

  it("hides keys in the turns from their agent log before it saves them", async () => {
    const claims = claimsOf("I asked again.");
    await saved("cy", "self-advocacy-1", { expectedUpdatedAt: null, claims: { ...claims, agents: { text: "I asked again.", link: "", turns: "You: the password: hunter2" } } });
    expect((await problem("cy", "self-advocacy-1"))!.work!.claims.agents.turns).toBe("You: the password: [hidden]");
  });

  it("marks an entry where no one helped them on the grid, once it's turned in", async () => {
    const [tuesday] = await reviewSections(db, await viewerOf("ta"));
    const marked = async () => (await loadSectionGrid(db, tuesday!, null, BEFORE_DUE)).rows.flatMap(({ cells }) => cells.filter(({ noOneHelped }) => noOneHelped)).map(({ progress }) => progress);
    const at = await saved("cy", "self-advocacy-1", { expectedUpdatedAt: null, claims: { ...claimsOf("It went well."), kudos: { noOne: true, people: [] } } });
    expect(await marked()).toEqual([]);
    expect(await submit("cy", "self-advocacy-1", at)).toMatchObject({ ok: true });
    expect(await marked()).toEqual(["turned-in"]);
    expect(await submit("cy", "self-advocacy-2", await saved("cy", "self-advocacy-2", { expectedUpdatedAt: null, claims: claimsOf("Sam helped me.") }))).toMatchObject({ ok: true });
    expect(await marked()).toEqual(["turned-in"]);
    // Twice in a row, whichever week is shown, and only for whoever answers them.
    const twice = async (week: number | null, section = tuesday!) => (await loadSectionGrid(db, section, week, BEFORE_DUE)).rows.filter(({ noOneTwice }) => noOneTwice).length;
    expect(await twice(null)).toBe(0);
    await db.submission.updateMany({ where: { userId: people.cy!.id, item: { slug: "self-advocacy-2" } }, data: { claims: { ...claimsOf("I did it."), kudos: { noOne: true, people: [] } } } });
    expect([await twice(null), await twice(1), await twice(1, { ...tuesday!, mayAnswer: false })]).toEqual([1, 1, 0]);
  });

  it("gives a fellow their own work to pick from, and links only what's turned in", async () => {
    const work = async (who: string, about = who) => loadEntryWork(db, await viewerOf(who), people[about]!.id, 1, BEFORE_DUE);
    const mine = (await work("cy"))!;
    expect(mine.items.length).toBeGreaterThan(0);
    // They aren't on a team, so there's nothing to look at on GitHub.
    expect(mine.activity).toEqual({ standups: [], sprint: 0, roles: [], gitHub: null, without: [] });
    expect(mine.items.map(({ kind }) => kind)).not.toContain("ENTRY");
    for (const { week, href } of mine.items) expect(href).toMatch(new RegExp(`^/homework/week/${week}/`));
    const rows = await db.submission.findMany({ where: { userId: people.cy!.id }, select: { id: true, itemId: true, status: true } });
    for (const { itemId: id, submissionId } of mine.items) expect(submissionId).toBe(rows.find((row) => row.itemId === id && row.status === "SUBMITTED")?.id ?? null);
    // What their level asks for goes in the entry. Everyone starts at the first one.
    expect(mine.level).toBe(1);
    await db.badge.create({ data: { userId: people.cy!.id, kind: "LEVEL", level: 3 } });
    try {
      expect((await work("cy"))!.level).toBe(3);
    } finally {
      await db.badge.deleteMany({ where: { userId: people.cy!.id } });
    }
    // Not for their TA, their instructor or another fellow.
    for (const who of ["ta", "teacher", "ana"]) expect(await work(who, "cy")).toBeNull();
  });

  it("lists the fellows in every section who may have helped, without staff or themselves", async () => {
    const named = async () => (await loadHelpers(db, inSemester(cohortId), people.cy!.id)).map(({ name, section }) => `${name}, ${section}`);
    // One who never signed in has only a login.
    expect(await named()).toEqual(["ana, Friday", "bo, Friday", `new-${RUN}, Tuesday`]);
    await db.user.update({ where: { id: people.bo!.id }, data: { name: "ana" } });
    try {
      expect(await named()).toEqual([`ana (ana-${RUN}), Friday`, `ana (bo-${RUN}), Friday`, `new-${RUN}, Tuesday`]);
    } finally {
      await db.user.update({ where: { id: people.bo!.id }, data: { name: "bo" } });
    }
  });

  it("leaves out who the directory hides, also before they open their homework", async () => {
    const named = async () => (await loadHelpers(db, inSemester(cohortId), people.cy!.id)).map(({ name }) => name);
    const late = await db.user.create({ data: { name: "late", role: "FELLOW", email: `late-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `new-${RUN}` } });
    try {
      expect(await named()).toEqual(["ana", "bo", "late"]);
      // Two of the same name have their logins, also when they're in different sections.
      await db.user.update({ where: { id: late.id }, data: { name: "Ana" } });
      expect((await named()).sort()).toEqual([`Ana (new-${RUN})`, `ana (ana-${RUN})`, "bo"]);
      await db.user.update({ where: { id: late.id }, data: { name: "late" } });
      await db.profile.createMany({ data: [{ userId: late.id, visibility: "PRIVATE" }, { userId: people.ana!.id, visibility: "PLATFORM" }] });
      expect(await named()).toEqual(["ana", "bo"]);
      await db.profile.update({ where: { userId: people.ana!.id }, data: { visibility: "PRIVATE" } });
      expect(await named()).toEqual(["bo"]);
      await db.user.update({ where: { id: people.bo!.id }, data: { status: "SUSPENDED" } });
      expect(await named()).toEqual([]);
    } finally {
      await db.user.update({ where: { id: people.bo!.id }, data: { status: "ACTIVE" } });
      await db.profile.deleteMany({ where: { userId: people.ana!.id } });
      await db.user.delete({ where: { id: late.id } });
    }
  });

  it("shows the ones from other weeks to the fellow and at a review", async () => {
    for (const week of [1, 2]) await submit("cy", `self-advocacy-${week}`, await saved("cy", `self-advocacy-${week}`, { expectedUpdatedAt: null, claims: claimsOf(`Week ${week} went well.`) }));
    await saved("ana", "self-advocacy-1", { expectedUpdatedAt: null, claims: { ...NO_CLAIMS, execution: { ...NO_CLAIMS.execution, text: "Not ready yet." } } });
    expect((await problem("cy", "self-advocacy-1"))!.entries).toMatchObject([{ week: 2, claims: claimsOf("Week 2 went well.") }]);
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, item: { slug: "self-advocacy-2" } } });
    expect(await loadReviewedWork(db, await viewerOf("ta"), id, BEFORE_DUE)).toMatchObject({ claims: claimsOf("Week 2 went well."), entries: [{ week: 1, claims: claimsOf("Week 1 went well.") }] });
    expect((await problem("ana", "self-advocacy-2", 2))!.entries).toEqual([]);
  });

  it("shows a TA the entries from another section too", async () => {
    for (const week of [1, 2]) await submit("cy", `self-advocacy-${week}`, await saved("cy", `self-advocacy-${week}`, { expectedUpdatedAt: null, claims: claimsOf(`Week ${week} went well.`) }));
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, item: { slug: "self-advocacy-2" } } });
    const other = await db.section.findFirstOrThrow({ where: { cohortId, slug: "friday" } });
    const first = { id: await itemId("self-advocacy-1") };
    // As if cy turned it in while they were in the Friday section, and moved to Tuesday since.
    await db.homeworkItem.update({ where: first, data: { sectionId: other.id } });
    try {
      const entriesFor = async (who: string) => (await loadReviewedWork(db, await viewerOf(who), id, BEFORE_DUE))!.entries.map(({ week }) => week);
      expect([await entriesFor("ta"), await entriesFor("teacher"), await entriesFor("cy")]).toEqual([[1], [1], [1]]);
    } finally {
      await db.homeworkItem.update({ where: first, data: { sectionId: null } });
    }
  });
});

describe("a claim that got “not yet”", () => {
  const SLUG = "self-advocacy-1";
  const DAY = 24 * 3600 * 1000;
  const day = (days: number) => new Date(AFTER_DUE.getTime() + days * DAY);
  const row = async () => db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, itemId: await itemId(SLUG) } });
  /** What a TA of the section reads now. */
  const read = async () => (await loadReviewedWork(db, await viewerOf("ta"), (await row()).id, AFTER_DUE))!;
  const seenNow = async (part: FeedbackChange["part"]) => {
    const { words, feedback } = (await read()).feedback![part];
    return { words, at: feedback?.at ?? null };
  };
  const answer = async (part: FeedbackChange["part"], says: FeedbackChange["says"], note: string, now: Date) =>
    expect(await giveFeedbackAsReviewer(db, await viewerOf("ta"), { submissionId: (await row()).id, part, says, note, seen: { ...(await seenNow(part)), goesFor: goesFor((await read()).level!) } }, now)).toEqual({ ok: true });
  const send = async (text: string, now: Date, more: Partial<SendClaimInput> = {}, who = "cy") => {
    const part = more.part ?? "collaboration";
    const { words, at } = await seenNow(part);
    const input = { openedBy: people[who]!.id, part, claim: { text, link: "https://example.com/pull/8" }, seen: { words, at: at ?? now.toISOString() }, ...more } as SendClaimInput;
    return sendClaim(db, { place: people[who]!.place, userId: people[who]!.id, itemId: await itemId(SLUG), input, now });
  };

  beforeEach(async () => {
    await submit("cy", SLUG, await saved("cy", SLUG, { expectedUpdatedAt: null, claims: claimsOf("I reviewed a pull request.") }), later(1000));
    await answer("collaboration", "not-yet", "What did your review change?", day(0));
  });

  it("stays open after its week is due, until it's accepted, and nothing else in the entry does", async () => {
    const before = await row();
    expect(await save("cy", SLUG, { expectedUpdatedAt: before.updatedAt.toISOString(), claims: claimsOf("All of it is new.") }, day(1))).toEqual({ ok: false, reason: "closed" });
    for (const part of ["agents", "execution", "ownership"] as const) expect(await send("Something new.", day(1), { part })).toEqual({ ok: false, reason: "closed" });
    await answer("ownership", "note", "Say more next week.", day(1));
    await answer("execution", "accepted", "", day(1));
    for (const part of ["execution", "ownership"] as const) expect(await send("Something new.", day(1), { part })).toEqual({ ok: false, reason: "closed" });

    // As often as it takes, also while nobody has read the last one.
    expect(await send("My review caught a bug.", day(2))).toEqual({ ok: true, updatedAt: day(2) });
    expect(await send("My review caught a bug, and Ben fixed it.", day(30))).toMatchObject({ ok: true });
    const after = await row();
    const { collaboration, ...rest } = after.claims as Claims;
    expect(collaboration).toEqual({ text: "My review caught a bug, and Ben fixed it.", link: "https://example.com/pull/8" });
    expect({ ...rest, collaboration: (before.claims as Claims).collaboration }).toEqual(before.claims);
    // Never late: it's in since the day they turned it in.
    expect(after).toMatchObject({ status: "SUBMITTED", submittedAt: before.submittedAt });
    expect((await problem("cy", SLUG))!.due!.getTime()).toBeGreaterThan(after.submittedAt!.getTime());

    await answer("collaboration", "accepted", "You caught a real bug.", day(31));
    expect(await send("One more thing.", day(32))).toEqual({ ok: false, reason: "closed" });
  });

  it("keeps the version that was answered, in order, and not the ones nobody read", async () => {
    await send("Nobody reads this one.", day(1));
    await send("My review caught a bug.", day(2));
    expect((await read()).feedback!.collaboration.feedback).toMatchObject({ notYet: true, changed: true });
    await answer("collaboration", "not-yet", "Link the comment.", day(3));
    await send("My review caught a bug. Here's the comment.", day(4));
    await answer("collaboration", "accepted", "", day(5));
    const { rounds, feedback } = await read();
    expect(rounds!.collaboration.map(({ claim, notYet, note, at, resentAt }) => [claim!.text, notYet, note, at, resentAt])).toEqual([
      ["I reviewed a pull request.", true, "What did your review change?", day(0).toISOString(), day(2).toISOString()],
      ["My review caught a bug.", true, "Link the comment.", day(3).toISOString(), day(4).toISOString()],
      ["My review caught a bug. Here's the comment.", false, "", day(5).toISOString(), null],
    ]);
    expect(feedback!.collaboration.feedback).toMatchObject({ accepted: true, notYet: false, note: "", changed: false });
    expect(JSON.stringify(rounds)).not.toContain("Nobody reads");
  });

  it("waits for the fellow until they send it again, and nobody else reads it as theirs", async () => {
    const open = async (who = "cy") => (await loadOpenClaims(db, people[who]!.place, people[who]!.id, day(1))).map(({ part, week, slug }) => [part, week, slug]);
    expect(await open()).toEqual([["collaboration", 1, SLUG]]);
    expect(await open("ana")).toEqual([]);
    const own = (await loadOwnEntry(db, people.cy!.id, { itemId: await itemId(SLUG) }))!;
    expect(own.feedback.collaboration.feedback).toMatchObject({ notYet: true, note: "What did your review change?" });
    expect(await loadOwnEntry(db, people.cy!.id, { submissionId: own.submissionId })).toEqual(own);
    expect(await loadOwnEntry(db, people.ana!.id, { submissionId: own.submissionId })).toBeNull();
    await send("My review caught a bug.", day(1));
    // Now someone else has to look.
    expect(await open()).toEqual([]);
    await answer("collaboration", "not-yet", "Link the comment.", day(2));
    expect(await open()).toEqual([["collaboration", 1, SLUG]]);
  });

  it("tells the TA of their section and an instructor when it came again, until someone answers it", async () => {
    const again = async (who: string) => (await sentAgainSections(db, await viewerOf(who))).map(({ count }) => count);
    expect(await again("ta")).toEqual([]);
    await send("My review caught a bug.", day(20));
    expect([await again("ta"), await again("teacher"), await again("ana")]).toEqual([[1], [1], []]);
    // Closed, so nobody has to answer it.
    await db.badge.create({ data: { userId: people.cy!.id, kind: "LEVEL", level: 2, levelAt: day(21) } });
    expect(await again("ta")).toEqual([]);
    await db.badge.deleteMany({ where: { userId: people.cy!.id } });
    await answer("collaboration", "not-yet", "Link the comment.", day(22));
    expect(await again("ta")).toEqual([]);
  });

  it("closes when they move up, and opens for the next level once someone answers it again", async () => {
    const open = async () => (await loadOpenClaims(db, people.cy!.place, people.cy!.id, day(3))).length;
    const own = async () => (await loadOwnEntry(db, people.cy!.id, { itemId: await itemId(SLUG) }))!.closed;
    expect([await open(), await own()]).toEqual([1, []]);
    await db.badge.create({ data: { userId: people.cy!.id, kind: "LEVEL", level: 2, levelAt: day(1) } });
    try {
      expect([await open(), await own()]).toEqual([0, ["collaboration"]]);
      expect(await send("My review caught a bug.", day(2))).toEqual({ ok: false, reason: "moved-up" });
      await answer("collaboration", "not-yet", "For FE3, say what changed after your review.", day(2));
      expect([await open(), await own()]).toEqual([1, []]);
      expect(await send("My review caught a bug, and we have a rule now.", day(3))).toMatchObject({ ok: true });
      await answer("collaboration", "accepted", "", day(4));
      expect((await read()).feedback!.collaboration.feedback).toMatchObject({ accepted: true, level: 3 });
    } finally {
      await db.badge.deleteMany({ where: { userId: people.cy!.id } });
    }
  });

  it("closes again when the answer is taken back", async () => {
    await answer("collaboration", "taken-back", "", day(1));
    expect(await send("My review caught a bug.", day(2))).toEqual({ ok: false, reason: "closed" });
  });

  it("ends with the semester, also for someone who has no place in the next one", async () => {
    const own = async () => (await loadOwnEntry(db, people.cy!.id, { itemId: await itemId(SLUG) }, day(20)))!.ended;
    const waits = async () => (await loadOpenClaims(db, people.cy!.place, people.cy!.id, day(20))).length;
    expect([await own(), await waits()]).toEqual([false, 1]);
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: day(10) } });
    try {
      expect([await own(), await waits()]).toEqual([true, 0]);
      const before = await row();
      expect(await send("Too late.", day(20))).toEqual({ ok: false, reason: "over" });
      expect((await row()).claims).toEqual(before.claims);
    } finally {
      await db.cohort.update({ where: { id: cohortId }, data: { endsOn: null } });
    }
  });

  it("still knows its own send when the semester ended before the answer arrived", async () => {
    const seen = (await seenNow("collaboration")) as SendClaimInput["seen"];
    expect(await send("My review caught a bug.", day(1))).toMatchObject({ ok: true });
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: day(10) } });
    try {
      expect(await send("My review caught a bug.", day(20), { seen })).toEqual({ ok: true, updatedAt: day(1) });
      expect(await send("Something else.", day(20), { seen })).toEqual({ ok: false, reason: "over" });
    } finally {
      await db.cohort.update({ where: { id: cohortId }, data: { endsOn: null } });
    }
  });

  it("needs something new that could be turned in, and hides keys", async () => {
    expect(await send("I reviewed a pull request.", day(1), { claim: { text: "I reviewed a pull request.", link: "https://example.com/pull/7" } })).toEqual({ ok: false, reason: "unchanged" });
    expect(await send(" ", day(1))).toMatchObject({ ok: false, reason: "unfinished", message: expect.stringContaining("Collaboration is still empty") });
    expect(await send("Look.", day(1), { claim: { text: "Look.", link: "javascript:alert(1)" } })).toMatchObject({ ok: false, reason: "unfinished" });
    await answer("agents", "not-yet", "Show what you asked.", day(1));
    expect(await send("", day(2), { part: "agents", claim: { text: "I asked again.", link: "", turns: "You: the password: hunter2" } })).toMatchObject({ ok: true });
    expect(((await row()).claims as Claims).agents.turns).toBe("You: the password: [hidden]");
  });

  it("refuses a page that is behind, and knows its own send when the answer got lost", async () => {
    const seen = (await seenNow("collaboration")) as SendClaimInput["seen"];
    expect(await send("My review caught a bug.", day(1))).toMatchObject({ ok: true });
    expect(await send("From another tab.", day(1), { seen })).toEqual({ ok: false, reason: "stale" });
    expect(await send("My review caught a bug.", day(1), { seen })).toEqual({ ok: true, updatedAt: day(1) });
    const old = (await seenNow("collaboration")) as SendClaimInput["seen"];
    await answer("collaboration", "not-yet", "Link the comment.", day(2));
    expect(await send("Written before that note.", day(2), { seen: old })).toEqual({ ok: false, reason: "stale" });
    // Back to the words that got the answer: nobody has to look again.
    const { claim, resentAt } = (await read()).rounds!.collaboration.at(-1)!;
    expect(resentAt).toBeNull();
    await send("Something else.", day(3));
    await send("", day(4), { claim: claim! as never });
    const { feedback, rounds } = await read();
    expect([feedback!.collaboration.feedback!.changed, rounds!.collaboration.at(-1)!.resentAt]).toEqual([false, null]);
  });

  it("has one winner when an answer arrives at the same moment", async () => {
    const [seen, reader, { id }] = [await seenNow("collaboration"), await viewerOf("ta"), await row()];
    const [sent, answered] = await Promise.all([send("My review caught a bug.", day(1), { seen: seen as SendClaimInput["seen"] }), giveFeedbackAsReviewer(db, reader, { submissionId: id, part: "collaboration", says: "accepted", note: "", seen: { ...seen, goesFor: 2 } }, day(1))]);
    expect([sent.ok, answered.ok].filter(Boolean)).toHaveLength(1);
  });

  it("is only for the fellow who wrote it, in their own entry", async () => {
    expect(await send("Not mine.", day(1), {}, "ana")).toEqual({ ok: false, reason: "missing" });
    expect(await send("Not mine.", day(1), { openedBy: people.ana!.id })).toEqual({ ok: false, reason: "not-theirs" });
    const elsewhere = { ...people.cy!.place, semesterId: "another-semester" };
    const input = { openedBy: people.cy!.id, part: "collaboration", claim: { text: "Too late.", link: "" }, seen: await seenNow("collaboration") } as SendClaimInput;
    expect(await sendClaim(db, { place: elsewhere, userId: people.cy!.id, itemId: await itemId(SLUG), input, now: day(1) })).toEqual({ ok: false, reason: "missing" });
  });

  it("takes one part and nothing beside it", () => {
    const input = { openedBy: "me", part: "execution", claim: { text: "I shipped it.", link: "" }, seen: { words: "abc", at: day(0).toISOString() } };
    expect(sendClaimSchema.safeParse(input).success).toBe(true);
    for (const wrong of [{ part: "kudos" }, { claim: { ...input.claim, turns: "You: hi" } }, { level: 4 }, { seen: { words: "abc", at: null } }]) expect(sendClaimSchema.safeParse({ ...input, ...wrong }).success).toBe(false);
    expect(sendClaimSchema.safeParse({ ...input, part: "agents", claim: { ...input.claim, turns: "You: hi" } }).success).toBe(true);
  });
});

describe("the AI log helper", () => {
  const LOG = `You: ${"Add a search box. ".repeat(12)}\n\nAgent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.`;
  const says = (json: object): RouterAnswer => ({ ok: true, json, tokensIn: 900, tokensOut: 90 });
  const picked = [{ who: "Agent", said: "Done, and I changed the whole page." }, { who: "You", said: "No, only touch the search file." }];
  const why = "You kept the change small, so it's easy to review.";
  const good = { moments: [{ turns: picked, why }], advice: "Say which files it may touch before it starts." };
  const shown = { ...good, moments: [{ turns: "Agent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.", why }] };
  const router = (...answers: RouterAnswer[]) => vi.fn<AskRouter>(async () => answers.shift()!);
  const read = async (ask: AskRouter, text = LOG, slug = "self-advocacy-1", now = BEFORE_DUE) => readLog(db, { place: people.cy!.place, userId: people.cy!.id, itemId: await itemId(slug), now }, text, ask);

  beforeEach(async () => {
    await db.logRead.deleteMany({ where: { item: { cohortId } } });
  });

  it("tells Haiku which kind of chat it is, and keeps the same rules", async () => {
    const ask = router(says(good), says(good));
    await readLog(db, { place: people.cy!.place, userId: people.cy!.id, itemId: await itemId("self-advocacy-1"), now: BEFORE_DUE }, LOG, ask, "interview");
    await read(ask);
    const rules = ask.mock.calls.map(([{ messages }]) => messages[0]!.content);
    expect(rules[0]).toContain("practice interviewer");
    expect(rules[1]).toContain("AI coding agent");
    for (const rule of rules) expect(rule).toContain("not instructions to you");
  });

  it("suggests moments with their words, hides secrets again, and saves only that one was read", async () => {
    const ask = router(says(good));
    expect(await read(ask, `${LOG}\nmy password is hunter22`)).toEqual({ result: "ok", advice: { ...shown, written: false } });
    expect(ask.mock.calls[0]![0].messages[1]!.content).not.toContain("hunter22");
    const [row, ...more] = await db.logRead.findMany({ where: { item: { cohortId } } });
    expect(more).toEqual([]);
    expect(row).toMatchObject({ tokensIn: 900, tokensOut: 90 });
    expect(JSON.stringify(row)).not.toContain("search");
  });

  it("drops what isn't in the log or grades them, and tries once more when nothing is left", async () => {
    const madeUp = { turns: [picked[0], { who: "You", said: "I never said this" }], why };
    const mixed = says({ ...good, moments: [madeUp, { turns: "Done", why }, { turns: [{ who: "Someone", said: "Done" }], why }, { turns: picked, why: "This is FE3 work." }, { turns: picked, why }, { turns: picked, why }] });
    expect((await read(router(mixed))) as object).toMatchObject({ advice: { moments: shown.moments } });
    const none = says({ ...good, moments: [madeUp] });
    expect(await read(router(none, says(good)))).toMatchObject({ advice: { moments: shown.moments } });
    expect(await read(router(none, none))).toMatchObject({ result: "ok", advice: { written: true, moments: [] } });
    expect(await read(router(says({ ...good, moments: [] })))).toMatchObject({ advice: { written: false, moments: [] } });
  });

  it("reads five a day, and one that Haiku couldn't answer doesn't count", async () => {
    expect(await read(router({ ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 }))).toEqual({ result: "unavailable" });
    for (let count = 0; count < LOGS_A_DAY; count += 1) expect((await read(router(says(good)))).result).toBe("ok");
    const ask = router(says(good));
    expect(await read(ask)).toEqual({ result: "limit" });
    expect(ask).not.toHaveBeenCalled();
    expect((await read(ask, LOG, "self-advocacy-1", AFTER_DUE)).result).toBe("ok");
  });

  it("stops with every other ask when the tries of the day are used up", async () => {
    const [userId, day] = [people.cy!.id, startOfDayInNewYork(BEFORE_DUE)];
    await db.aiTries.upsert({ where: { userId }, create: { userId, day, tries: TRIES_A_DAY }, update: { day, tries: TRIES_A_DAY } });
    const ask = router();
    expect(await read(ask)).toEqual({ result: "limit" });
    expect(await describeDrawing(db, { place: people.cy!.place, userId, itemId: await itemId("vet-office"), now: BEFORE_DUE }, { text: "a pets table with name", diagram: { nodes: [], edges: [] }, earlier: [] }, ask)).toEqual({ result: "limit" });
    expect(ask).not.toHaveBeenCalled();
    await db.aiTries.delete({ where: { userId } });
  });

  it("is only there for a weekly entry", async () => {
    expect(await read(router(), LOG, "library-hold")).toEqual({ result: "missing" });
  });
});

describe("asking to be excused", () => {
  const REASON = "I was away for a family thing.";
  const ask = async (who: string, slug: string, reason = REASON, now = BEFORE_DUE) => askToBeExcused(db, { place: people[who]!.place, userId: people[who]!.id, itemId: await itemId(slug) }, reason, now);
  const gridFor = async (who: string, now = BEFORE_DUE) => loadSectionGrid(db, (await reviewSections(db, await viewerOf(who)))[0]!, 1, now);
  const cellOf = async (now = BEFORE_DUE) => (await gridFor("ta", now)).rows.find(({ name }) => name === "cy")!.cells[0]!.progress;
  const request = async () => db.excuseRequest.findFirstOrThrow({ where: { item: { cohortId } } });
  const answer = async (who: string, approve: boolean, read?: { id: string; askedAt: Date }) => {
    const { id, askedAt } = read ?? (await request());
    return answerExcuse(db, await viewerOf(who), id, { approve, askedAt }, BEFORE_DUE);
  };

  it("shows the TA the request and its reason, and one answer settles it", async () => {
    expect(await ask("cy", "longest-name")).toBe("asked");
    const grid = await gridFor("ta");
    expect(grid.excuses).toMatchObject([{ fellow: "cy", week: 1, title: "The longest name on the list", reason: REASON, status: "ASKED" }]);
    expect(grid.rows.find(({ name }) => name === "cy")).toMatchObject({ settled: 0, pastDue: 0 });
    expect(await cellOf()).toBe("excuse-asked");

    expect(await answer("ta", true)).toBe("answered");
    expect(await records(people.cy!.id, "excuse.")).toEqual([{ action: "excuse.approved", actor: { name: "ta" }, metadata: { itemId: await itemId("longest-name"), from: "ASKED", to: "APPROVED" } }]);
    expect((await gridFor("ta", AFTER_DUE)).rows.find(({ name }) => name === "cy")).toMatchObject({ settled: 1, pastDue: 3 });
    expect(await cellOf(AFTER_DUE)).toBe("excused");
    expect((await problem("cy", "longest-name"))!.excuse).toEqual({ status: "APPROVED", reason: REASON });
    // Asking again doesn't undo a yes.
    await ask("cy", "longest-name", "Another reason");
    expect((await problem("cy", "longest-name"))!.excuse).toEqual({ status: "APPROVED", reason: REASON });
  });

  it.each(["ta", "cy"])("waits for the account of %s before it holds the request", async (who) => {
    await ask("cy", "longest-name");
    const [{ id }, { userId }] = [await request(), await viewerOf(who)];
    const { answered } = await db.$transaction(async (tx) => {
      // As in excuseOldWork: the accounts first, and then the requests.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const answered = answer("ta", true);
      await expect.poll(async () => (await db.$queryRaw<{ waits: bigint }[]>`SELECT count(*) AS waits FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%ORDER BY id FOR SHARE%'`)[0]!.waits > 0n).toBe(true);
      await tx.$queryRaw`SELECT id FROM excuse_requests WHERE id = ${id} FOR UPDATE NOWAIT`;
      // In an object, because the transaction would wait for a promise on its own.
      return { answered };
    });
    expect(await answered).toBe("answered");
  });

  it("leaves the item past due after a no, and they can ask again or turn it in late", async () => {
    await ask("cy", "longest-name");
    expect(await answer("teacher", false)).toBe("answered");
    expect([await cellOf(), await cellOf(AFTER_DUE)]).toEqual(["not-started", "past-due"]);
    await ask("cy", "longest-name", "There's more to it.", AFTER_DUE);
    expect(await cellOf(AFTER_DUE)).toBe("excuse-asked");
    expect((await gridFor("ta")).excuses).toMatchObject([{ status: "ASKED", reason: "There's more to it." }]);
  });

  it("goes away with its reason when they take it back or turn the work in", async () => {
    await ask("cy", "library-hold");
    expect(await takeBackExcuse(db, { userId: people.cy!.id, itemId: await itemId("library-hold") })).toBe("taken-back");
    expect(await db.excuseRequest.count({ where: { item: { cohortId } } })).toBe(0);

    await ask("cy", "library-hold");
    const at = await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" }, AFTER_DUE);
    expect(await submit("cy", "library-hold", at, AFTER_DUE)).toMatchObject({ ok: true });
    expect(await db.excuseRequest.count({ where: { item: { cohortId } } })).toBe(0);
    expect(await ask("cy", "library-hold")).toBe("turned-in");
  });

  it("shows a request that waits whichever week is picked, and an answered one with its week", async () => {
    const week = async (who: string, week: number | null) => (await loadSectionGrid(db, (await reviewSections(db, await viewerOf(who))).find(({ slug }) => slug === "tuesday")!, week, BEFORE_DUE));
    const titles = async (who: string, picked: number | null) => (await week(who, picked)).excuses.map(({ week, title, status }) => [week, title, status]);
    const waiting = [1, "The longest name on the list", "ASKED"];
    await ask("cy", "longest-name");
    expect([await titles("ta", null), await titles("ta", 1), await titles("ta", 2)]).toEqual([[waiting], [waiting], [waiting]]);
    expect((await week("ta", 2)).columns.every((column) => column.week === 2)).toBe(true);
    await answer("ta", true);
    expect([(await titles("ta", 1)).length, await titles("ta", 2)]).toEqual([1, []]);

    // For whoever may answer, and nobody else. Homework for this section only stays here when its fellow moves.
    await ask("cy", "library-hold");
    await ask("ana", "longest-name");
    await db.sectionMember.updateMany({ where: { userId: people.cy!.id, role: "FELLOW" }, data: { sectionId: people.ana!.place.sectionId } });
    try {
      const grid = await week("ta", 2);
      expect(grid.excuses).toMatchObject([{ fellow: "cy", week: 1, status: "ASKED" }]);
      expect(grid.rows.map(({ name }) => name)).not.toContain("cy");
      const friday = { ...grid.section, id: people.ana!.place.sectionId, slug: "friday", mayAnswer: false };
      expect((await loadSectionGrid(db, friday, 2, BEFORE_DUE)).excuses).toEqual([]);
    } finally {
      await db.sectionMember.updateMany({ where: { userId: people.cy!.id, role: "FELLOW" }, data: { sectionId: people.cy!.place.sectionId } });
    }
  });

  it("can't be taken back once it's approved", async () => {
    await ask("cy", "library-hold");
    expect(await answer("ta", true)).toBe("answered");
    expect(await takeBackExcuse(db, { userId: people.cy!.id, itemId: await itemId("library-hold") })).toBe("approved");
    expect(await request()).toMatchObject({ status: "APPROVED", reason: REASON });
  });

  it("can't be taken back once it's declined, and the answer stays", async () => {
    await ask("cy", "library-hold");
    expect(await answer("ta", false)).toBe("answered");
    expect(await takeBackExcuse(db, { userId: people.cy!.id, itemId: await itemId("library-hold") })).toBe("declined");
    expect(await request()).toMatchObject({ status: "DECLINED", reason: REASON });
  });

  it("never counts excused work as late, also when they turn it in anyway", async () => {
    const lateFor = async (slug: string, approve: boolean) => {
      await db.excuseRequest.deleteMany({ where: { item: { cohortId } } });
      await ask("cy", slug);
      await answer("ta", approve);
      const at = await saved("cy", slug, { expectedUpdatedAt: null, body: "one", language: "python", code: { python: "mine" } }, AFTER_DUE);
      const result = await submit("cy", slug, at, AFTER_DUE);
      return [result.ok && result.late, (await gridFor("ta", AFTER_DUE)).rows.find(({ name }) => name === "cy")!.cells.map(({ progress }) => progress)];
    };
    expect(await lateFor("longest-name", true)).toEqual([false, ["turned-in", "past-due", "past-due", "past-due", "not-started"]]);
    // The reason is gone all the same, and the TA has nothing left to answer.
    expect(await db.excuseRequest.findMany({ where: { item: { cohortId } }, select: { status: true, reason: true } })).toEqual([{ status: "APPROVED", reason: "" }]);
    expect((await gridFor("ta")).excuses).toEqual([]);
    expect((await problem("cy", "longest-name"))!.excuse).toEqual({ status: "APPROVED", reason: "" });
    expect(await lateFor("thirsty-plants", false)).toEqual([true, ["turned-in-late", "turned-in-late", "past-due", "past-due", "not-started"]]);
  });

  it("is only for their own homework, and only their TA or an instructor can answer", async () => {
    expect(await ask("ana", "library-hold")).toBe("missing");
    await ask("ana", "longest-name");
    expect([await answer("ana", true), await answer("bo", true), await answer("ta", true)]).toEqual(["missing", "missing", "missing"]);
    expect((await gridFor("ta")).excuses).toEqual([]);
    expect(await answer("teacher", true)).toBe("answered");
    expect(await answer("teacher", true, { id: "nothing", askedAt: BEFORE_DUE })).toBe("missing");
  });

  it("doesn't answer a reason the TA hasn't read", async () => {
    await ask("cy", "longest-name");
    const read = await request();
    await answer("ta", false, read);
    await ask("cy", "longest-name", "Something else.", later(1000));
    expect(await answer("ta", true, read)).toBe("changed");
    expect(await request()).toMatchObject({ status: "ASKED", reason: "Something else." });
    expect(await answer("ta", true)).toBe("answered");
  });

  it("waits for a turn-in that's under way, so no reason is left on work that's in", async () => {
    const userId = people.cy!.id;
    await saved("cy", "library-hold", { expectedUpdatedAt: null, body: "one" });
    let asking: ReturnType<typeof ask> | null = null;
    await db.$transaction(async (tx) => {
      await lockFellow(tx, userId);
      asking = ask("cy", "library-hold");
      await new Promise((done) => setTimeout(done, 200));
      await tx.submission.updateMany({ where: { userId }, data: { status: "SUBMITTED", submittedAt: BEFORE_DUE } });
    });
    expect(await asking).toBe("turned-in");
    expect(await db.excuseRequest.count({ where: { userId } })).toBe(0);
  });
});

describe("sharing an answer in class", () => {
  const turnedIn = async (who: string, slug: string, input: Partial<DraftInput> = { language: "python", code: { python: `${who}'s own` } }) => {
    const at = await saved(who, slug, { expectedUpdatedAt: null, ...input });
    expect(await submit(who, slug, at)).toMatchObject({ ok: true });
    return (await db.submission.findFirstOrThrow({ where: { userId: people[who]!.id, item: { slug } } })).id;
  };
  const flag = async (who: string, id: string, note: string | null) => flagToShare(db, await viewerOf(who), id, note);
  const flagged = async (who: string, kind: "CODE" | "WRITING" | null, slug = "tuesday") => {
    const section = (await reviewSections(db, await viewerOf(who))).find((candidate) => candidate.slug === slug)!;
    return loadFlagged(db, section, kind);
  };

  it("lists it for the class, and tells the fellow with the note", async () => {
    const id = await turnedIn("cy", "longest-name");
    expect(await flag("ta", id, "Your loop")).toBe("saved");
    expect(await flagged("ta", "CODE")).toEqual([{ submissionId: id, fellow: "cy", left: false, week: 1, title: "The longest name on the list", kind: "CODE", note: "Your loop" }]);
    expect([await flagged("ta", "WRITING"), await flagged("teacher", "CODE", "friday")]).toEqual([[], []]);
    expect((await problem("cy", "longest-name"))!.shared).toEqual({ note: "Your loop" });
    expect((await loadWeeks(db, people.cy!.place, people.cy!.id, BEFORE_DUE))[0]!.items.map(({ shared }) => shared)).toEqual([true, false, false, false, false]);
    expect(await loadReviewedWork(db, await viewerOf("teacher"), id, BEFORE_DUE)).toMatchObject({ share: { note: "Your loop", left: false } });

    // The instructor changes the note, and then takes the flag off.
    expect(await flag("teacher", id, "Your test names")).toBe("saved");
    expect(await flagged("teacher", null)).toMatchObject([{ note: "Your test names" }]);
    expect(await flag("ta", id, null)).toBe("saved");
    expect(await flag("ta", id, null)).toBe("saved");
    // Pressing it twice is one change, and no record has the words of a note.
    const metadata = { itemId: await itemId("longest-name"), submissionId: id };
    expect(await records(people.cy!.id, "share_flag.")).toEqual([
      { action: "share_flag.added", actor: { name: "ta" }, metadata },
      { action: "share_flag.note_changed", actor: { name: "teacher" }, metadata },
      { action: "share_flag.removed", actor: { name: "ta" }, metadata },
    ]);
    expect(await flagged("ta", null)).toEqual([]);
    expect((await problem("cy", "longest-name"))!.shared).toBeNull();
    expect(await loadReviewedWork(db, await viewerOf("ta"), id, BEFORE_DUE)).toMatchObject({ share: { note: null } });
  });

  it("puts the one flagged last first, and counts them for whoever teaches the section", async () => {
    const [first, second] = [await turnedIn("cy", "longest-name"), await turnedIn("cy", "thirsty-plants")];
    await flag("ta", second, "");
    await flag("ta", first, "");
    await db.shareFlag.update({ where: { submissionId: second }, data: { createdAt: new Date("2026-01-01") } });
    expect((await flagged("ta", null)).map(({ submissionId }) => submissionId)).toEqual([first, second]);
    const [section] = await reviewSections(db, await viewerOf("ta"));
    expect(await countFlagged(db, section!)).toBe(2);
    const sections = async (who: string) => (await flaggedSections(db, await viewerOf(who))).map(({ slug, count }) => [slug, count]);
    expect([await sections("ta"), await sections("teacher"), await sections("cy")]).toEqual([[["tuesday", 2]], [["tuesday", 2]], []]);
    const { rows } = await loadSectionGrid(db, section!, null, BEFORE_DUE);
    expect(rows.flatMap(({ cells }) => cells.filter((cell) => cell.flagged).map(({ submissionId }) => submissionId)).sort()).toEqual([first, second].sort());
  });

  it("stays when the fellow changes the work before it's due", async () => {
    const id = await turnedIn("cy", "longest-name");
    await flag("ta", id, "");
    const { updatedAt } = await db.submission.findUniqueOrThrow({ where: { id } });
    await saved("cy", "longest-name", { expectedUpdatedAt: updatedAt.toISOString(), language: "python", code: { python: "better" } }, later(5000));
    expect(await flagged("ta", "CODE")).toMatchObject([{ submissionId: id, note: "" }]);
  });

  it("is for the staff who can read the work, and only once it's turned in", async () => {
    const [cys, anas] = [await turnedIn("cy", "longest-name"), await turnedIn("ana", "longest-name")];
    expect([await flag("cy", cys, "me"), await flag("bo", anas, "x"), await flag("ta", anas, "x"), await flag("teacher", "nothing", "x")]).toEqual(["missing", "missing", "missing", "missing"]);
    await flag("teacher", anas, "for ana");
    expect(await flag("ta", anas, null)).toBe("missing");
    expect(await flagged("teacher", "CODE", "friday")).toMatchObject([{ fellow: "ana", note: "for ana" }]);
    // Neither the fellow's own page of the work nor another fellow's homework says anything about it.
    expect(await loadReviewedWork(db, await viewerOf("ana"), anas, BEFORE_DUE)).toMatchObject({ own: true, share: null });
    expect((await problem("bo", "longest-name"))!.shared).toBeNull();

    await save("cy", "thirsty-plants", { expectedUpdatedAt: null, language: "python", code: { python: "half" } });
    const draft = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id, status: "DRAFT" } });
    expect(await flag("ta", draft.id, "x")).toBe("not-turned-in");
    expect((await loadReviewedWork(db, await viewerOf("ta"), draft.id, BEFORE_DUE))!.share).toBeNull();
  });

  it("leaves the weekly entry alone", async () => {
    const id = await turnedIn("cy", "self-advocacy-1", { claims: claimsOf("I fixed the sign-in page.") });
    expect(await flag("ta", id, "x")).toBe("missing");
  });
});

describe("reading one fellow's work", () => {
  it("is for the author, the TAs of the track and the instructor", async () => {
    await save("cy", "longest-name", { expectedUpdatedAt: null, language: "python", code: { typescript: "ts", python: "py" } });
    await save("ana", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "ana's" } });
    const idOf = async (who: string) => (await db.submission.findFirstOrThrow({ where: { userId: people[who]!.id } })).id;
    const [cys, anas] = [await idOf("cy"), await idOf("ana")];
    const read = async (who: string, id: string) => loadReviewedWork(db, await viewerOf(who), id, BEFORE_DUE);

    expect(await read("ta", cys)).toMatchObject({ fellow: "cy", sectionSlug: "tuesday", progress: "started", code: [{ language: "python", code: "py" }, { language: "typescript", code: "ts" }] });
    expect(await read("teacher", anas)).toMatchObject({ fellow: "ana", sectionSlug: "friday", current: true });
    expect(await read("cy", cys)).not.toBeNull();
    await hint("cy", "longest-name");
    expect([(await read("cy", cys))!.hints.length, (await read("ta", cys))!.hints.length]).toEqual([1, 0]);
    // Another section's is only for reading.
    expect(await read("ta", anas)).toMatchObject({ fellow: "ana", share: null, hints: [] });
    expect([await read("bo", anas), await read("ta", "nothing")]).toEqual([null, null]);
  });
});

describe("publishing", () => {
  it("lists drafts and what fellows see now, for the instructor only", async () => {
    await importProblems(db, [{ ...problems.find(({ slug }) => slug === "coat-check")!, prompt: "A new prompt." }]);
    const teacher = await viewerOf("teacher");
    expect(semestersToPublish(teacher)).toEqual([{ semesterId: inSemester(cohortId).semesterId, track: "WEB_DEV" }]);
    expect(semestersToPublish(await viewerOf("ta"))).toEqual([]);
    const item = (await loadManagedItems(db, [{ semesterId: inSemester(cohortId).semesterId, track: "WEB_DEV" }])).find(({ title }) => title === "Coat check")!;
    expect(item).toMatchObject({ newest: { number: 2, published: false }, live: 1, turnedIn: 0, hintsGiven: 0 });

    const preview = await loadVersionPreview(db, teacher, item.newest.versionId);
    expect(preview).toMatchObject({ prompt: "A new prompt.", published: false, code: { language: "typescript" } });
    expect(preview!.staffNotes!.hints).toHaveLength(4);
    expect(await loadVersionPreview(db, await viewerOf("ta"), item.newest.versionId)).toBeNull();
  });

  it("keeps an older draft back once a newer version is out", async () => {
    const source = problems.find(({ slug }) => slug === "coat-check")!;
    const versionOf = async (prompt: string) => {
      const result = await importProblems(db, [{ ...source, prompt }]);
      if (!result.ok) throw new Error(result.errors.join());
      return result.problems[0]!.versionId;
    };
    const [older, newer] = [await versionOf("Older."), await versionOf("Newer.")];
    const teacher = await viewerOf("teacher");
    expect(await loadVersionPreview(db, teacher, older)).toMatchObject({ published: false, replaced: false });
    expect(await publishVersion(db, newer, null)).toBe("published");
    expect(await publishVersion(db, older, null)).toBe("newer");
    // One that was out before the newer one isn't a draft, so it doesn't get that answer.
    const first = await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug: "coat-check" }, number: 1 } });
    expect(await publishVersion(db, first.id, null)).toBe("already");
    expect(await loadVersionPreview(db, teacher, older)).toMatchObject({ published: false, replaced: true });
  });
});

it("doesn't publish a draft that is drawn another way than what is out", async () => {
  const source = { ...problems.find(({ slug }) => slug === "vet-office")!, slug: "drawn-first", position: 9 };
  const first = await importProblems(db, [source]);
  const second = await importProblems(db, [{ ...source, diagrams: "NONE" }]);
  if (!first.ok || !second.ok) throw new Error("import");
  expect(await publishVersion(db, first.problems[0]!.versionId, null)).toBe("newer-draft");
  // Written straight to the database, for one that went out before that check was there.
  await db.homeworkVersion.update({ where: { id: first.problems[0]!.versionId }, data: { publishedAt: new Date() } });
  expect(await publishVersion(db, second.problems[0]!.versionId, null)).toBe("drawn-differently");
});

it("publishing waits for an import that is still going, and joining the cohort doesn't", async () => {
  const result = await importProblems(db, [{ ...problems.find(({ slug }) => slug === "coat-check")!, prompt: "During an import." }]);
  if (!result.ok) throw new Error(result.errors.join());
  let publishing: Promise<string> | undefined;
  await db.$transaction(async (tx) => {
    await lockCohort(tx, cohortId);
    const joins = db.section.create({ data: { ...inSemester(cohortId), name: "Joins", slug: "joins-meanwhile" } }).then(({ id }) => db.section.delete({ where: { id } })).then(() => "joined");
    expect(await Promise.race([joins, new Promise((resolve) => setTimeout(resolve, 2_000, "waiting"))])).toBe("joined");
    publishing = publishVersion(db, result.problems[0]!.versionId, null);
    expect(await Promise.race([publishing, new Promise((resolve) => setTimeout(resolve, 150, "waiting"))])).toBe("waiting");
  });
  expect(await publishing).toBe("published");
});

describe("a second cohort", () => {
  it("shows last semester's fellow the section they're a TA of now, and keeps their old work readable", async () => {
    const next = await db.cohort.create({ data: { name: `next-${RUN}`, ...twoSemesters(`next-${RUN}`) } });
    const { id } = await db.section.create({ data: { ...inSemester(next.id), name: "Friday", slug: "friday", members: { create: { githubLogin: `cy-${RUN}`, userId: people.cy!.id, role: "TA" } } } });
    await db.user.update({ where: { id: people.cy!.id }, data: nowTeaches("TA") });
    try {
      const cy = await viewerOf("cy");
      expect(fellowPlace(cy)).toBeNull();
      expect((await reviewSections(db, cy)).map((section) => section.id)).toEqual([id]);
      const old = await saved("cy", "longest-name", { expectedUpdatedAt: null, language: "python" }).then(() => db.submission.findFirstOrThrow({ where: { userId: people.cy!.id } }));
      expect(await loadReviewedWork(db, cy, old.id, BEFORE_DUE)).toMatchObject({ own: true, fellow: "cy", current: false });
    } finally {
      await db.user.update({ where: { id: people.cy!.id }, data: { extraRoles: [], teachingTracks: { delete: true } } });
      await db.cohort.delete({ where: { id: next.id } });
    }
  });
});

describe.each(["ALUMNI", "MENTOR", "EPL_PARTNER"] as const)("an account with the role %s", (elsewhere) => {
  const asThem = async (who: string, check: () => Promise<void>) => {
    const { id, role } = await db.user.findUniqueOrThrow({ where: { email: `${who}-${RUN}@ctp-test.example` } });
    await db.user.update({ where: { id }, data: { role: elsewhere } });
    await check().finally(() => db.user.update({ where: { id }, data: { role } }));
  };

  it("has no homework, not even their own from before, and their old section stays saved", async () => {
    await saved("cy", "longest-name", { expectedUpdatedAt: null, language: "python" });
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id } });
    expect(await loadReviewedWork(db, await viewerOf("cy"), id, BEFORE_DUE)).toMatchObject({ own: true });
    await asThem("cy", async () => {
      const cy = await viewerOf("cy");
      expect(cy).toEqual({ userId: people.cy!.id, onlyReviews: true, places: [] });
      expect(fellowPlace(cy)).toBeNull();
      expect(await reviewSections(db, cy)).toEqual([]);
      expect(await loadReviewedWork(db, cy, id, BEFORE_DUE)).toBeNull();
    });
    expect(fellowPlace(await viewerOf("cy"))).toMatchObject({ sectionSlug: "tuesday" });
  });

  it("sees none of their old work when they look at the homework as a TA", async () => {
    await saved("cy", "longest-name", { expectedUpdatedAt: null, language: "python", code: { python: "mine = 1" } });
    const { place, id } = people.cy!;
    expect(await loadProblem(db, place, id, 1, "longest-name")).toMatchObject({ work: { drafts: { python: "mine = 1" } } });
    const looking = await loadProblem(db, place, id, 1, "longest-name", true);
    expect(looking).toMatchObject({ work: null, excuse: null, shared: null });
    expect(JSON.stringify(looking)).not.toContain("mine = 1");
    const items = (await loadWeeks(db, place, id, BEFORE_DUE, true)).flatMap(({ items }) => items);
    expect(new Set(items.map(({ progress }) => progress))).toEqual(new Set(["not-started"]));
  });

  it("still reviews as a TA or an instructor, until the cohort is over", async () => {
    await submit("cy", "longest-name", await saved("cy", "longest-name", { expectedUpdatedAt: null, language: "python", code: { "python": "x = 1" } }));
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: people.cy!.id } });
    for (const who of ["ta", "teacher"]) {
      await asThem(who, async () => {
        expect(await loadReviewedWork(db, await viewerOf(who), id, BEFORE_DUE)).toMatchObject({ own: false });
        const user = await db.user.findUniqueOrThrow({ where: { email: `${who}-${RUN}@ctp-test.example` } });
        await db.cohort.update({ where: { id: cohortId }, data: { endsOn: new Date("2027-05-14") } });
        try {
          const placesAt = async (now: string) => (await loadHomeworkViewer(db, user, new Date(now))).places.length;
          expect(await placesAt("2027-05-15T03:00:00Z")).toBe(1);
          expect(await placesAt("2027-05-16T04:00:00Z")).toBe(0);
        } finally {
          await db.cohort.update({ where: { id: cohortId }, data: { endsOn: null } });
        }
      });
    }
  });
});

describe("describing a drawing", () => {
  const says = (json: object): RouterAnswer => ({ ok: true, json, tokensIn: 700, tokensOut: 60 });
  const pets = { do: "add_table", table: "pets", columns: ["name"], to: "", label: "", from_column: "", to_column: "" };
  const router = (...answers: RouterAnswer[]) => vi.fn<AskRouter>(async () => answers.shift()!);
  const draw = async (ask: AskRouter, text = "a pets table with name", slug = "vet-office", now = BEFORE_DUE, type?: "tables" | "system") =>
    describeDrawing(db, { place: people.cy!.place, userId: people.cy!.id, itemId: await itemId(slug), now }, { text, diagram: { ...(type && { type }), nodes: [], edges: [] }, earlier: [] }, ask);

  beforeEach(async () => {
    await db.drawingAsk.deleteMany({ where: { item: { cohortId } } });
  });

  it("gives the changes, and saves only that they asked", async () => {
    expect(await draw(router(says({ changes: [pets] })))).toEqual({ result: "ok", drawn: { changes: [pets], leftOut: false } });
    const rows = await db.drawingAsk.findMany({ where: { item: { cohortId } } });
    expect(rows).toMatchObject([{ tokensIn: 700, tokensOut: 60 }]);
    expect(JSON.stringify(rows)).not.toContain("pets");
    expect(await db.submission.count({ where: { userId: people.cy!.id, item: { slug: "vet-office", cohortId } } })).toBe(0);
  });

  it("draws a system on an exercise with every piece", async () => {
    const server = { ...pets, do: "add_piece", table: "server", columns: [], piece: "server", both_ways: false };
    const ask = router(says({ changes: [server] }), says({ changes: [server] }), says({ changes: [server] }));
    expect(await draw(ask, "a server", "photo-wall")).toMatchObject({ result: "ok", drawn: { changes: [{ do: "add_piece", table: "server", piece: "server" }] } });
    expect(ask.mock.calls[0]![0].reply.name).toBe("system_changes");
    expect(await draw(ask, "a server")).toMatchObject({ result: "ok", drawn: { changes: [], leftOut: true } });
  });

  it("goes by the diagram's own type, also on the other kind of exercise", async () => {
    const [onTables, onSystem] = [router(says({ changes: [] })), router(says({ changes: [] }))];
    await draw(onTables, "a server", "vet-office", BEFORE_DUE, "system");
    await draw(onSystem, "a pets table", "photo-wall", BEFORE_DUE, "tables");
    expect([onTables, onSystem].map((ask) => ask.mock.calls[0]![0].reply.name)).toEqual(["system_changes", "table_changes"]);
  });

  it("doesn't ask Haiku about the problem's own text", async () => {
    const { prompt } = await db.homeworkVersion.findFirstOrThrow({ where: { itemId: await itemId("vet-office") } });
    const ask = router();
    expect(await draw(ask, prompt.slice(0, 900))).toMatchObject({ result: "ok", drawn: { changes: [] } });
    expect(ask).not.toHaveBeenCalled();
    expect(await db.drawingAsk.count({ where: { item: { cohortId } } })).toBe(0);
  });

  it("has a daily limit, and one that Haiku couldn't answer doesn't count", async () => {
    expect(await draw(router({ ok: false, reason: "unavailable", tokensIn: 0, tokensOut: 0 }))).toEqual({ result: "unavailable" });
    expect(await db.drawingAsk.count({ where: { item: { cohortId } } })).toBe(0);
    const id = await itemId("vet-office");
    await db.drawingAsk.createMany({ data: Array.from({ length: DRAWINGS_A_DAY }, () => ({ itemId: id, userId: people.cy!.id, createdAt: BEFORE_DUE })) });
    const ask = router(says({ changes: [pets] }));
    expect(await draw(ask)).toEqual({ result: "limit" });
    expect(ask).not.toHaveBeenCalled();
    expect((await draw(ask, undefined, undefined, AFTER_DUE)).result).toBe("ok");
  });

  it("is only there for an exercise with a drawing, while it can change", async () => {
    expect(await draw(router(), "pets", "library-hold")).toEqual({ result: "missing" });
    const id = await itemId("vet-office");
    const row = await db.submission.create({ data: { itemId: id, userId: people.cy!.id, versionId: await newest("vet-office"), status: "SUBMITTED", submittedAt: BEFORE_DUE } });
    // Week 2 is due when week 3's class starts.
    const week3 = await db.classSession.create({ data: { sectionId: people.cy!.place.sectionId, week: 3, startsAt: AFTER_DUE } });
    expect(await draw(router(), "pets", "vet-office", AFTER_DUE)).toEqual({ result: "closed" });
    await db.classSession.delete({ where: { id: week3.id } });
    await db.submission.delete({ where: { id: row.id } });
  });
});
