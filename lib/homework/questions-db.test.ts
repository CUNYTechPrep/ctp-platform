// Sets of questions from the import to the score: who sees the right answers and when, opening and closing a quiz,
// and what can be saved. Against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import type { AskRouter } from "../ai/classroom-router";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { teaches, twoSemesters } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer, reviewSections } from "./access";
import { saveDraft } from "./drafts";
import { loadHomeworkFeed } from "./feed";
import { loadProblem, loadWeeks } from "./fellow";
import { importProblems } from "./import";
import { loadInterview, talk } from "./interviewer";
import type { ChatLine, Say } from "./interview-state";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { loadKey } from "./question-keys";
import type { Replies } from "./questions";
import { closeQuiz, loadQuizSections } from "./quiz";
import { loadReviewedWork, loadSectionGrid } from "./review";
import { setDates } from "./schedule";
import { saveSections, sectionsSchema } from "./sections";
import { turnIn } from "./turn-in";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const root = fileURLToPath(new URL("../../", import.meta.url));
const RUN = randomUUID().slice(0, 8);
const COHORT = `asked-${RUN}`;
/** Week 1 has begun in both sections. Week 2 begins on Friday first, and on Tuesday after that. */
const NOW = new Date("2027-02-01T12:00:00Z");
const FRIDAY_DUE = new Date("2027-02-06T12:00:00Z");
const ALL_DUE = new Date("2027-02-20T12:00:00Z");
const WHY = "WHY-MARK";

let cohortId = "";
let quiz: ParsedProblem;
let homework: ParsedProblem;
const ids: Record<string, string> = {};
const sections: Record<string, string> = {};
const viewer = async (name: string, now = NOW) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }), now);
const place = async (name: string) => fellowPlace(await viewer(name))!;
const item = (slug: string) => db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug }, include: { versions: { orderBy: { number: "desc" } } } });
const see = async (name: string, slug: string, now = NOW) => loadProblem(db, await place(name), ids[name]!, 1, slug, false, now);
/** How they did, once it shows. */
const results = async (...who: Parameters<typeof see>) => {
  const found = (await see(...who))!.results;
  if (!found || found === "waiting") throw new Error("No results yet");
  return found;
};
const save = async (name: string, slug: string, replies: Replies, now = NOW) => {
  const { id } = await item(slug);
  const before = await db.submission.findUnique({ where: { itemId_userId: { itemId: id, userId: ids[name]! } }, select: { updatedAt: true } });
  const { versions } = await item(slug);
  return saveDraft(db, { place: await place(name), userId: ids[name]!, itemId: id, input: { expectedUpdatedAt: before?.updatedAt.toISOString() ?? null, versionId: versions[0]!.id, openedBy: ids[name]!, replies }, now });
};
const give = async (name: string, slug: string, now = NOW) => {
  const { id, versions } = await item(slug);
  const before = await db.submission.findUnique({ where: { itemId_userId: { itemId: id, userId: ids[name]! } }, select: { updatedAt: true } });
  return turnIn(db, { place: await place(name), userId: ids[name]!, itemId: id, expectedUpdatedAt: before?.updatedAt.toISOString() ?? null, versionId: versions[0]!.id, openedBy: ids[name]!, lateIsFine: false, now });
};
const close = async (name: string, section: string, now = NOW) => closeQuiz(db, await viewer(name), { itemId: (await item(quiz.slug)).id, sectionId: sections[section]! }, now);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const accounts = { ana: {}, ben: {}, cal: {}, dee: {}, ta: teaches("TA"), teacher: teaches("INSTRUCTOR"), dsTeacher: teaches("INSTRUCTOR", "DATA_SCIENCE") };
  for (const [name, more] of Object.entries(accounts)) ids[name] = (await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`.toLowerCase(), emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), ...more } })).id;
  const people = (list: [string, string][]) => list.map(([name, role]) => ({ github: `${name}-${RUN}`, role }));
  const made = [
    { name: "Friday", slug: "friday", classes: [{ week: 1, startsAt: "2027-01-29T20:00:00Z" }, { week: 2, startsAt: "2027-02-05T20:00:00Z" }], members: people([["ana", "FELLOW"], ["ben", "FELLOW"], ["cal", "FELLOW"], ["ta", "TA"], ["teacher", "INSTRUCTOR"]]) },
    { name: "Tuesday", slug: "tuesday", classes: [{ week: 1, startsAt: "2027-01-30T20:00:00Z" }, { week: 2, startsAt: "2027-02-09T20:00:00Z" }], members: people([["dee", "FELLOW"], ["teacher", "INSTRUCTOR"]]) },
    { name: "Data", slug: "data", track: "data-science", classes: [{ week: 1, startsAt: "2027-01-28T20:00:00Z" }], members: people([["dsTeacher", "INSTRUCTOR"]]) },
  ];
  expect(await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections: made }))).toMatchObject({ ok: true });
  for (const { id, slug } of await db.section.findMany({ where: { cohortId } })) sections[slug] = id;
  const parsed = parseProblems(
    readProblemFolders(join(root, "examples/homework"))
      .filter(({ folder }) => /park-quiz|snack-bar-questions/.test(folder))
      .map(({ folder, files }) => ({
        folder: folder.replace("spring-2027", COHORT).replace("week-02", "week-01"),
        files: { ...files, "problem.md": files["problem.md"]!.replace(/^week: 2$/m, "week: 1"), "questions.md": files["questions.md"]!.replaceAll("**Why:**", `**Why:** ${WHY}`) },
      })),
  );
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  quiz = parsed.problems.find((one) => one.quiz)!;
  homework = parsed.problems.find((one) => !one.quiz)!;
  expect(await importProblems(db, [quiz, homework], NOW)).toMatchObject({ ok: true });
  expect(await publishVersion(db, (await item(homework.slug)).versions[0]!.id, null, { now: NOW })).toBe("published");
});
afterAll(async () => {
  const targets = [...(await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } })), ...(await db.section.findMany({ where: { cohortId }, select: { id: true } }))].map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { targetId: { in: targets } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

const rightReplies = (problem: ParsedProblem): Replies => Object.fromEntries(problem.questionSet!.key.flatMap(({ right }, index) => (right ? [[String(index + 1), { picked: right }]] : [])));
const picks = () => quiz.questionSet!.questions.length;

describe("a quiz", () => {
  it("isn't there for a fellow until it's opened in their section, whatever the class dates say", async () => {
    expect(await see("ana", quiz.slug)).toBeNull();
    expect(JSON.stringify(await loadWeeks(db, await place("ana"), ids.ana!, ALL_DUE))).not.toContain(quiz.slug);
    expect(await save("ana", quiz.slug, { "1": { picked: [0] } })).toMatchObject({ ok: false });
  });
  it("can't get a date, and opens only in sections someone picks", async () => {
    const { id, versions } = await item(quiz.slug);
    expect(await setDates(db, await viewer("teacher"), { sectionIds: [sections.friday!], itemId: id, when: "usual" }, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(await publishVersion(db, versions[0]!.id, ids.teacher!, { now: NOW })).toBe("pick-sections");
    expect(await publishVersion(db, versions[0]!.id, ids.teacher!, { sectionIds: [sections.friday!], now: NOW })).toBe("published");
    expect((await item(quiz.slug)).versions[0]!.publishedAt).toBeNull();
    expect(await see("ana", quiz.slug)).toMatchObject({ quiz: true, quizOver: false, due: null, results: null });
    expect(await see("dee", quiz.slug)).toBeNull();
  });
  it("saves question by question, and refuses an answer that doesn't fit", async () => {
    expect(await save("ana", quiz.slug, { "1": rightReplies(quiz)["1"]! })).toMatchObject({ ok: true });
    expect(await save("ana", quiz.slug, { "2": rightReplies(quiz)["2"]! })).toMatchObject({ ok: true });
    expect(Object.keys((await see("ana", quiz.slug))!.work!.replies)).toEqual(["1", "2"]);
    const wrong: Replies[] = [{ "99": { picked: [0] } }, { "1": { picked: [7] } }, { "1": { code: { python: "x" } } }];
    for (const one of wrong) expect(await save("ana", quiz.slug, one)).toMatchObject({ ok: false });
    expect(await save("ana", homework.slug, { "1": { picked: [0, 1] } })).toMatchObject({ ok: false });
  });
  it("can be turned in and changed while it's open, with no score yet", async () => {
    expect(await give("cal", quiz.slug)).toMatchObject({ ok: false, reason: "empty" });
    expect(await save("ben", quiz.slug, rightReplies(quiz))).toMatchObject({ ok: true });
    expect(await give("ben", quiz.slug)).toMatchObject({ ok: true });
    expect(await save("ben", quiz.slug, { "1": { picked: [] } })).toMatchObject({ ok: true });
    expect((await see("ben", quiz.slug))!.results).toBeNull();
  });
  it("is closed by an instructor of its track only", async () => {
    for (const name of ["ana", "ta", "dsTeacher"]) expect(await close(name, "friday"), name).toMatchObject({ ok: false, status: 404 });
    expect(await close("teacher", "tuesday")).toMatchObject({ ok: false, status: 409 });
    expect(await loadQuizSections(db, (await item(quiz.slug)).id, NOW)).toMatchObject([{ name: "Friday", state: "open", turnedIn: 1, working: 1 }, { name: "Tuesday", state: "waiting" }]);
  });
  it("turns in what's saved when it closes, and nothing changes after", async () => {
    expect(await close("teacher", "friday")).toEqual({ ok: true });
    const later = new Date(NOW.getTime() + 60_000);
    expect(await close("teacher", "friday", later)).toMatchObject({ ok: false, status: 409 });
    expect(await see("ana", quiz.slug, later)).toMatchObject({ quizOver: true, work: { status: "SUBMITTED" } });
    expect(await save("ana", quiz.slug, { "3": { picked: [0] } }, later)).toEqual({ ok: false, reason: "closed" });
    expect(await give("ana", quiz.slug, later)).toEqual({ ok: false, reason: "closed" });
    expect(await publishVersion(db, (await item(quiz.slug)).versions[0]!.id, ids.teacher!, { sectionIds: [sections.friday!], now: later })).not.toBe("published");
    const log = await db.auditLog.findMany({ where: { action: "homework.quiz_closed", targetId: (await item(quiz.slug)).id } });
    expect(log).toMatchObject([{ actorId: ids.teacher, metadata: { sections: [sections.friday], turnedInByClosing: 1 } }]);
  });
  it("isn't late for anyone it was closed on", async () => {
    const feed = await loadHomeworkFeed(db, await viewer("ana"), ids.ana!, new Date(NOW.getTime() + 60_000));
    expect(feed!.items.find(({ title }) => title === quiz.title)).toMatchObject({ state: "turned-in" });
    const missed = await loadHomeworkFeed(db, await viewer("cal"), ids.cal!, new Date(NOW.getTime() + 60_000));
    expect(missed!.todo.some(({ title }) => title === quiz.title)).toBe(false);
  });
  it("shows how they did only when every section is done", async () => {
    const later = new Date(NOW.getTime() + 60_000);
    for (const name of ["ana", "ben"]) expect((await see(name, quiz.slug, later))!.results).toBe("waiting");
    expect(await see("cal", quiz.slug, later)).toMatchObject({ quizOver: true, questions: null, results: null });
    expect(JSON.stringify([await see("ana", quiz.slug, later), await see("cal", quiz.slug, later)])).not.toContain(WHY);

    expect(await publishVersion(db, (await item(quiz.slug)).versions[0]!.id, ids.teacher!, { sectionIds: [sections.tuesday!], now: later })).toBe("published");
    expect((await see("ana", quiz.slug, later))!.results).toBe("waiting");
    expect(await close("teacher", "tuesday", later)).toEqual({ ok: true });
    const after = new Date(later.getTime() + 1);
    expect(await results("ana", quiz.slug, after)).toMatchObject({ score: { right: 2, of: picks() }, key: { length: picks() } });
    expect(await results("ben", quiz.slug, after)).toMatchObject({ score: { right: picks() - 1 } });
    expect(JSON.stringify(await see("ana", quiz.slug, after))).toContain(WHY);
  });
});

describe("questions for homework", () => {
  it("are due like other homework, and never show how code is solved", async () => {
    expect(await save("ana", homework.slug, { ...rightReplies(homework), "3": { language: "python", code: { python: "def f(): return 1" } } })).toMatchObject({ ok: true });
    expect(await save("ana", homework.slug, { "4": { language: "python", code: { python: "x" } } })).toMatchObject({ ok: false });
    expect(await give("ana", homework.slug)).toMatchObject({ ok: true });
    expect((await see("ana", homework.slug))!.results).toBeNull();
    expect((await see("ana", homework.slug, FRIDAY_DUE))!.results).toBe("waiting");
    const { key, score } = await results("ana", homework.slug, ALL_DUE);
    expect(score).toEqual({ right: 2, of: 2, code: 2, codeAnswered: 1 });
    expect(key.map(({ solution }) => solution)).toEqual([null, null, null, null]);
    expect(key[3]!.why).toBeNull();
  });
});

describe("the right answers", () => {
  it("are for a TA and an instructor of the track", async () => {
    const version = (await item(homework.slug)).versions[0]!.id;
    for (const name of ["ta", "teacher"]) expect(await loadKey(db, await viewer(name), version), name).toHaveLength(4);
    for (const name of ["ana", "dsTeacher"]) expect(await loadKey(db, await viewer(name), version), name).toBeNull();
  });
  it("are with someone's answers for a TA, and not for the fellow", async () => {
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: ids.ana!, item: { slug: homework.slug } } });
    expect((await loadReviewedWork(db, await viewer("ta"), id, NOW))!.questions!.key).toHaveLength(4);
    expect(JSON.stringify(await loadReviewedWork(db, await viewer("ana"), id, NOW))).not.toContain(WHY);
  });
  it("give the score in the section's grid", async () => {
    const section = (await reviewSections(db, await viewer("ta"))).find(({ id }) => id === sections.friday)!;
    const { columns, rows } = await loadSectionGrid(db, section, null, NOW);
    const at = columns.findIndex(({ quiz: isQuiz }) => isQuiz);
    expect(rows.map(({ name, cells }) => [name, cells[at]!.score?.right ?? null])).toEqual([["ana", 2], ["ben", picks() - 1], ["cal", null]]);
  });
  it("can be corrected without a new version, and count at once", async () => {
    const key = quiz.questionSet!.key.map((part, index) => (index === 0 ? { ...part, right: [part.right![0] === 0 ? 1 : 0] } : part));
    expect(await importProblems(db, [{ ...quiz, questionSet: { ...quiz.questionSet!, key } }], NOW)).toMatchObject({ problems: [{ change: "solution", version: 1 }] });
    expect((await results("ana", quiz.slug, ALL_DUE)).score.right).toBe(1);
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: (await item(quiz.slug)).id } }))).not.toContain(WHY);
  });
  it("are read in one place", () => {
    const files = ["app", "lib", "components"].flatMap((dir) => readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map((file) => join(dir, file))).filter((file) => /\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$/.test(file));
    expect(files.filter((file) => /\bhomeworkAnswerKey\b|\banswerKey:\s*(true|\{\s*select)/.test(readFileSync(join(root, file), "utf8")))).toEqual(["lib/homework/question-keys.ts"]);
  });
});

describe("the two follow-up questions", () => {
  // Someone nobody else here uses, so the scores above stay as they are.
  const OWN = "def order_total(prices):\n    return sum([price for price in prices])  # OWN-MARK";
  let codeAt = "";
  let clock = NOW.getTime();
  const who = async (name: string, slug = homework.slug, looking = false) => ({ place: await place(name), userId: ids[name]!, itemId: (await item(slug)).id, now: new Date((clock += 1_000)), looking });
  const router = (...replies: object[]) => vi.fn<AskRouter>(async () => ({ ok: true, json: { covered: true, in_trouble: false, ...replies.shift() }, tokensIn: 100, tokensOut: 10 }));
  let kept: ChatLine[] = [];
  const tell = async (say: Say, ask: AskRouter | null, name = "cal") => {
    const result = await talk(db, await who(name), say, ask, kept.map(({ position, text }) => ({ position, text })));
    if (result.result === "ok") kept = [...kept, ...result.said];
    return result;
  };
  const reset = async (name: string) => {
    kept = [];
    await db.chatMessage.deleteMany({ where: { userId: ids[name]! } });
    await db.submission.deleteMany({ where: { userId: ids[name]!, item: { slug: homework.slug, cohortId } } });
  };

  beforeAll(async () => {
    codeAt = String(homework.questionSet!.questions.findIndex((one) => one.type === "code" && one.starters.python) + 1);
    await reset("cal");
  });

  it("wait until it's turned in, and need code of their own", async () => {
    expect(await loadInterview(db, await who("cal"), true)).toMatchObject({ done: "empty", stuck: "closed" });
    await save("cal", homework.slug, { [codeAt]: { language: "python", code: { python: OWN } } });
    const ask = router();
    expect(await tell({ action: "done" }, ask)).toMatchObject({ result: "ok", said: [], interview: { done: "empty" } });
    expect(ask).not.toHaveBeenCalled();
    expect(await give("cal", homework.slug)).toMatchObject({ ok: true });
    expect(await loadInterview(db, await who("cal"), true)).toMatchObject({ done: null, closed: false });
    // Someone who only picked has nothing to ask about.
    await reset("ben");
    await save("ben", homework.slug, { "1": { picked: [0] } });
    await give("ben", homework.slug);
    expect(await loadInterview(db, await who("ben"), true)).toMatchObject({ done: "empty" });
  });

  it("are about their code, and never see the other questions, a pick or a right answer", async () => {
    await save("cal", homework.slug, { "1": { picked: [0] } });
    const ask = router({ kind: "closing", reply: "What does your function do with a very long order?" }, { kind: "closing", answered: true, reply: "And what would break it?" }, { kind: "answer", answered: true, reply: "Great, that's right!" });
    expect(await tell({ action: "message", text: "Which one is right in question 1?" }, ask)).toMatchObject({ result: "not-taken" });
    expect(await tell({ action: "stuck" }, ask)).toMatchObject({ result: "ok", said: [] });
    expect(ask).not.toHaveBeenCalled();
    expect(await tell({ action: "done" }, ask)).toMatchObject({ said: [{ kind: "DONE" }, { kind: "CLOSING" }], interview: { done: "answer" } });
    expect(await tell({ action: "message", text: "It reads each price once" }, ask)).toMatchObject({ said: [{ kind: "MESSAGE" }, { text: "And what would break it?" }] });
    const end = await tell({ action: "message", text: "A price that's text" }, ask);
    expect(end).toMatchObject({ interview: { done: "finished" } });
    expect(JSON.stringify(end)).not.toContain("that's right!");
    expect(await tell({ action: "message", text: "One more?" }, ask)).toMatchObject({ result: "not-taken" });

    const sent = JSON.stringify(ask.mock.calls);
    expect(sent).toContain("OWN-MARK");
    const { questions, key } = homework.questionSet!;
    const secret = [WHY, ...questions.flatMap((one) => (one.type === "choice" ? [one.prompt, ...one.options.filter((option) => option.length > 3)] : [])), ...key.flatMap(({ why, solution }) => [why, solution?.typescript, solution?.python])];
    for (const text of secret) if (text) expect(sent).not.toContain(JSON.stringify(text).slice(1, -1));
    const rows = await db.chatMessage.findMany({ where: { userId: ids.cal! } });
    expect(rows).toHaveLength(6);
    expect(JSON.stringify(rows)).not.toMatch(/OWN-MARK|reads each price|break it/);
  });

  it("are two written ones when AI is out", async () => {
    kept = [];
    await db.chatMessage.deleteMany({ where: { userId: ids.cal! } });
    const result = await tell({ action: "done" }, null);
    expect(result).toMatchObject({ said: [{ kind: "DONE" }, { kind: "CLOSING" }, { kind: "CLOSING" }], interview: { done: "finished", common: [] } });
  });

  it("aren't there for a quiz, or for anyone who looks after the section", async () => {
    expect(await loadInterview(db, await who("ben", quiz.slug), true)).toBeNull();
    expect(await loadInterview(db, await who("ben", homework.slug, true), true)).toBeNull();
  });
});
