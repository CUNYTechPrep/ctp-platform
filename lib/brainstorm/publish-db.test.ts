// Publish against the local Postgres (DATABASE_URL) and a made-up GitHub (scripts/github/practice-github.ts). Fixtures have a per-run suffix and are
// removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { readEvent } from "../github/events";
import { PLATFORM } from "../github/platform";
import { keepEvent } from "../github/store";
import { getPublisher } from "../github/write";
import { loadRepoWork, isFinished } from "../team-badges/milestones";
import { practiceGitHub, type PracticeIssue, type PracticeRepo } from "../../scripts/github/practice-github";
import type { Step } from "./board";
import type { PublishList, Published } from "./outgoing";
import type { NewIssue } from "./new-issue";
import { CHANGES_A_DAY, GOOD_FOR, KEPT_FOR_PRESSES, LISTS_A_DAY, makeIssue, makePublish, makeTake, runPublish, unpressedUntil } from "./publish";
import type { PickStep } from "./pick";
import { INSTRUCTOR, LIVE } from "../team-plan/live";
import { loadLiveLists } from "../team-plan/live-list";
import { loadOwnSprints } from "../team-plan/sprints";
import { FROM_ONE_TEAM_A_DAY, TAKES_A_DAY } from "./shared";
import { loadShared } from "./shared-service";
import { takenFromTeam } from "./taken";
import { canAddIssue, loadBrainstorm, loadNewIssue, loadPick, lookAtBoard, stepOnBoard, stepOnPick } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const at = (date: string) => new Date(`2094-${date}T20:00:00Z`);
const now = at("03-10");
const slugs: string[] = [];
let slug = "";
let cohortId = "";
let ids: Record<string, string> = {};
let hub: ReturnType<typeof practiceGitHub>;
let repo: PracticeRepo;
const ENV = { GITHUB_APP_URL: "http://localhost:1", BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: url };
const FEATURE = "type: feature";
const OWN = "module: owls";

const off = vi.hoisted(() => new Set<string>());
vi.mock("../experiments/flags", () => ({ isFlagEnabled: async (_db: unknown, key: string) => !off.has(key) }));

const account = (name: string) => `${name}-${slug}`;
const issue = (number: number, title: string, more: Partial<PracticeIssue> = {}): PracticeIssue => ({ id: 100 + number, number, title, body: `Words of ${title}`, state: "open", state_reason: null, labels: [FEATURE, OWN], milestone: 5, assignees: [], blockedBy: [], pull: false, user: { id: account("ana"), login: account("ana") }, ...more });

beforeEach(async () => {
  off.clear();
  wait.mockReset();
  ids = {};
  slug = `publish-${randomUUID().slice(0, 8)}`;
  slugs.push(slug);
  const SPRING = `${slug}:spring`;
  cohortId = (await db.cohort.create({ data: { name: slug, ...twoSemesters(slug, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  const classes = ["02-27", "03-06", "03-13", "03-20"].map((date, index) => ({ week: index + 3, startsAt: at(date) }));
  const { id: sectionId } = await db.section.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } });
  for (const name of ["ana", "ben", "larry", "pat"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${slug}@ctp-test.example`, githubLogin: account(name), emailVerified: true, role: "FELLOW", accounts: { create: { providerId: "github", accountId: account(name) } }, sessions: { create: { id: `session-${name}-${slug}`, token: `token-${name}-${slug}`, expiresAt: at("12-01") } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(slug, { SPRING: "WEB_DEV" }) } });
  }
  const name = `${slug}/map`;
  for (const [team, members, label] of [["owls", ["ana", "ben"], OWN], ["larks", ["larry"], "module: larks"]] as const)
    ids[team] = (await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", sectionId, name: team, brainstorms: true, repoUrl: `https://github.com/${name}`, repoLabels: [label], members: { create: members.map((member) => ({ userId: ids[member]!, joinedAt: at("02-01") })) } } })).id;
  const issues = [issue(1, "Old work", { milestone: 4, assignees: [{ id: account("ben"), login: account("ben") }] }), issue(2, "Place details"), issue(3, "Theirs", { labels: [FEATURE, "module: larks"] }), issue(4, "A pull request", { pull: true })];
  repo = { id: `repo-${slug}`, name, private: false, labels: [FEATURE, OWN, "module: larks"], milestones: [{ number: 4, title: "Week 4", state: "open" }, { number: 5, title: "Week 5: the map", state: "open" }], issues, members: null };
  hub = practiceGitHub([repo], ["ana", "ben", "larry"].map((one) => ({ id: account(one), login: account(one) })));
  await db.gitHubRepo.create({ data: { id: repo.id, installationId: RUN, fullName: name, private: false, milestones: { create: [4, 5].map((week) => ({ number: week, week, issues: 1, changedAt: at("03-01") })) }, issues: { create: issues.map((one) => ({ number: one.number, pull: one.pull, title: one.title, labels: one.labels, milestone: one.milestone, assigneeIds: one.assignees.map(({ id }) => id), authorId: one.user.id, openedAt: at("02-20"), changedAt: new Date("2020-01-01") })) } } });
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { installationId: RUN } });
  await db.auditLog.deleteMany({ where: { targetType: "team", targetId: { in: (await db.team.findMany({ where: { cohort: { name: { in: slugs } } }, select: { id: true } })).map(({ id }) => id) } } });
  await db.cohort.deleteMany({ where: { name: { in: slugs } } });
  await db.user.deleteMany({ where: { OR: slugs.map((one) => ({ email: { endsWith: `${one}@ctp-test.example` } })) } });
  await db.$disconnect();
});

const publisher = async () => (await getPublisher(ENV, hub.fetcher))!;
const board = async (who = "ana") => (await loadBrainstorm(db, ids[who]!, { team: null, sprint: 2 }, false, now)).page!;
const step = async (what: Step, who = "ana") => { const answer = await stepOnBoard(db, ids[who]!, { teamId: ids[who === "larry" ? "larks" : "owls"]!, sprint: 2, step: what }, false, now); if (!answer || !("is" in answer) || answer.is !== "board") throw new Error(JSON.stringify(answer)); return answer.page; };
const member = async (name: string) => (await db.teamMember.findFirstOrThrow({ where: { userId: ids[name]! }, select: { id: true } })).id;
const list = async (who = "ana", when = now) => makePublish(db, await publisher(), ids[who]!, { teamId: ids.owls!, sprint: 2 }, when);
const made = async (who = "ana") => { const answer = await list(who); if (!answer || !("rows" in answer)) throw new Error(JSON.stringify(answer)); return answer as PublishList; };
const wait = vi.fn(async () => {});
const press = async (id: string, who = "ana", when = now) => runPublish(db, await publisher(), { userId: ids[who]!, sessionId: `session-${who}-${slug}`, roles: ["FELLOW"] }, id, { clock: () => when, wait });
const go = async () => (await press((await made()).id)) as Published;
const said = ({ rows }: Published) => rows.map(({ title, result }) => [title, result.is]);
const newCard = async (title = "Photos", done = "It shows a photo", who: string | null = "ben") => {
  await step({ is: "add", title, done });
  const { key } = (await board()).cards.find((card) => card.title === title)!;
  await step({ is: "move", card: key, place: { member: who && (await member(who)), week: 5 } });
  return key;
};
const keyOf = (number: number) => `${repo.id}#${number}`;
const revOf = async (card: string) => (await board()).cards.find(({ key }) => key === card)!.rev;

describe("a press", () => {
  it("sends the list that they saw: new issues, changes, and what waits for what", async () => {
    const photos = await newCard();
    await step({ is: "edit", card: photos, rev: 1, title: "Photos", text: "It shows a photo", size: "small" });
    await step({ is: "link", card: photos, by: keyOf(2), on: true });
    await step({ is: "move", card: keyOf(1), place: { member: await member("ana"), week: 6 } });
    const seen = await made();
    expect(seen.rows.map(({ is, title }) => [is, title])).toEqual([["label", "The label “size: small”"], ["label", "The label “carried over: sprint 1”"], ["milestone", "The milestone “Week 6”"], ["new", "Photos"], ["change", "Old work"], ["link", "Photos"]]);
    expect([seen.people, seen.left]).toEqual([["ben", "ana"], []]);
    expect(hub.changes()).toEqual([]);

    const result = (await press(seen.id)) as Published;
    expect(said(result).map(([, is]) => is)).toEqual(Array(6).fill("done"));
    const photo = repo.issues.find(({ title }) => title === "Photos")!;
    // Exactly what the list showed.
    expect(photo).toMatchObject({ body: seen.rows[3]!.text, labels: [FEATURE, "size: small", OWN], milestone: 5, blockedBy: [102], assignees: [{ login: account("ben") }] });
    expect(repo.issues[0]).toMatchObject({ body: "Words of Old work", labels: [FEATURE, OWN, "carried over: sprint 1"], milestone: 6, assignees: [{ login: account("ana") }, { login: account("ben") }] });
    // The board has nothing left to send, and says where the old one came from.
    const page = await board();
    expect(page.cards.map(({ title, carried, changes }) => [title, carried, changes])).toEqual(expect.arrayContaining([["Photos", null, []], ["Old work", 1, []], ["Place details", null, []]]));
    expect(page.publishing).toBeNull();
    // A second between two changes, and every token given back.
    expect([wait.mock.calls.length, hub.open.size]).toEqual([5, 0]);
    expect(await made()).toMatchObject({ id: "", rows: [] });
  });
  it("leaves one line in the audit log, without a word of the cards, and nothing of them in its own row", async () => {
    await newCard("Secret plan", "Very own words");
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Place details", text: "Added words", size: null });
    const log = vi.spyOn(console, "log");
    const error = vi.spyOn(console, "error");
    await go();
    const lines = await db.auditLog.findMany({ where: { targetId: ids.owls!, action: "team.board_published" } });
    expect(lines).toHaveLength(1);
    expect(lines[0]!.metadata).toMatchObject({ team: "owls", sprint: 2, repo: repo.name, made: 1, changed: 1, linked: 0 });
    const rows = JSON.stringify(await db.boardPublish.findMany({ where: { teamId: ids.owls! } }));
    for (const words of ["Very own words", "Added words", "Words of"]) expect(rows + JSON.stringify(lines)).not.toContain(words);
    // No titles and no people either.
    for (const words of ["Secret plan", "Place details", "ben"]) expect(rows).not.toContain(words);
    for (const words of ["Secret plan", "practice-"]) expect(JSON.stringify([lines, log.mock.calls, error.mock.calls])).not.toContain(words);
    expect(repo.issues[1]!.body).toBe("Words of Place details\n\n## Added in the planning for Sprint 2\n\nAdded words");
    // The words aren't added a second time.
    expect((await made()).rows).toEqual([]);
  });
  it("keeps no words of an earlier list, also when there's nothing to publish anymore", async () => {
    const card = await newCard();
    const { id } = await made();
    await step({ is: "undo", card });
    expect((await made()).rows).toEqual([]);
    expect(await db.boardPublish.findUniqueOrThrow({ where: { id }, select: { items: true } })).toEqual({ items: [] });
  });
  it("leaves its list only as long as the board is there", async () => {
    await newCard();
    await made();
    const old = { endsAt: at("01-26") };
    await db.boardPublish.updateMany({ where: { teamId: ids.owls! }, data: old });
    await step({ is: "add", title: "Another", done: "" });
    expect(await db.boardPublish.count({ where: { teamId: ids.owls! } })).toBe(0);
  });
  it("works once, for one person, and only for the board they saw", async () => {
    await newCard();
    const { id } = await made();
    const both = await Promise.all([press(id), press(id, "ben")]);
    expect(both.filter((one) => one && "rows" in one)).toHaveLength(1);
    expect(await press(id)).toMatchObject({ ok: false });
    expect(repo.issues.filter(({ title }) => title === "Photos")).toHaveLength(1);

    await newCard("Second");
    const next = await made();
    await step({ is: "add", title: "Third", done: "" });
    expect(await press(next.id)).toMatchObject({ ok: false, message: expect.stringContaining("The board changed") });
    const old = await made();
    expect(await press(old.id, "ana", new Date(now.getTime() + 16 * 60_000))).toMatchObject({ ok: false });
    expect(repo.issues.some(({ title }) => title === "Second")).toBe(false);
  });
  it("is for the same list when two teammates look at the same board, and it's good for both", async () => {
    await newCard();
    const soon = new Date(now.getTime() + GOOD_FOR - 1_000);
    const [hers, his] = [await made(), (await list("ben", soon)) as PublishList];
    expect([his.id, his.rows]).toEqual([hers.id, hers.rows]);
    // Both looks count, each for its own day.
    expect((await db.boardPublish.findMany({ where: { teamId: ids.owls! }, orderBy: { createdAt: "asc" }, select: { createdAt: true } })).map(({ createdAt }) => createdAt)).toEqual([now, soon]);
    expect(await press(hers.id, "ana", new Date(soon.getTime() + GOOD_FOR))).toMatchObject({ is: "published" });
    expect(await press(his.id, "ben", new Date(soon.getTime() + GOOD_FOR))).toMatchObject({ ok: false });
    expect(repo.issues.filter(({ title }) => title === "Photos")).toHaveLength(1);
  });
  it("counts every look of a day, also on the one in the fall that has 25 hours", () => {
    expect(unpressedUntil(new Date("2026-11-02T04:10:00Z"))).toEqual(new Date("2026-11-01T04:00:00Z"));
    expect(unpressedUntil(new Date("2026-11-03T04:10:00Z"))).toEqual(new Date("2026-11-02T04:10:00Z"));
  });
  it("isn't for a list from before a teammate's, when GitHub has something else by then", async () => {
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "New title", text: "", size: null });
    const hers = await made();
    repo.issues[1]!.labels = [FEATURE, OWN, "help wanted"];
    const his = await made("ben");
    expect(his.id).not.toBe(hers.id);
    expect(await press(hers.id)).toMatchObject({ ok: false, message: expect.stringContaining("someone made a new one") });
    expect(said((await press(his.id, "ben")) as Published)).toEqual([["Place details", "done"]]);
  });
  it("keeps the words of one list for a team, whatever the next one is about", async () => {
    await newCard();
    const kept = async () => (await db.boardPublish.findMany({ where: { teamId: ids.owls! }, select: { id: true, items: true } })).filter(({ items }) => JSON.stringify(items) !== "[]").map(({ id }) => id);
    const boardList = await made();
    expect(await kept()).toEqual([boardList.id]);
    const ofOne = (await makeIssue(db, await publisher(), ids.ben!, { teamId: ids.owls!, title: "Free outlets", done: "", size: null, type: FEATURE, waitsFor: [] }, now)) as PublishList;
    expect(await kept()).toEqual([ofOne.id]);
    const again = await made();
    expect(await kept()).toEqual([again.id]);
    expect(await press(ofOne.id, "ben")).toMatchObject({ ok: false });
    expect(hub.changes()).toEqual([]);
  });
  it("gets its list also when the pages looked too often by themselves", async () => {
    await newCard();
    const looks = async (byItself: boolean) => makePublish(db, await publisher(), ids.ana!, { teamId: ids.owls!, sprint: 2 }, now, "BOARD", { byItself });
    await db.boardPublish.createMany({ data: Array.from({ length: LISTS_A_DAY - KEPT_FOR_PRESSES - 1 }, () => ({ teamId: ids.owls!, sprint: 2, repoId: repo.id, version: 0, items: [], createdAt: now, endsAt: at("03-13") })) });
    expect(await looks(true)).toMatchObject({ is: "list" });
    expect(await looks(true)).toMatchObject({ ok: false, message: expect.stringContaining("Look again") });
    expect(await looks(false)).toMatchObject({ is: "list" });
  });
  it("leaves every board as it is when a page looks by itself, also with two sprints open", async () => {
    const { id: sectionId } = await db.section.findFirstOrThrow({ where: { cohortId } });
    await db.classSession.createMany({ data: [{ sectionId, week: 7, startsAt: at("03-27") }, { sectionId, week: 8, startsAt: at("04-03") }] });
    // Sprint 3 is open to plan just before the last class of Sprint 2.
    const soon = new Date(at("03-20").getTime() - 30 * 60_000);
    const look = async (sprint: number, byItself = true) => makePublish(db, await publisher(), ids.ana!, { teamId: ids.owls!, sprint }, soon, "BOARD", { byItself });
    const add = async (sprint: number, title: string) => {
      const added = await stepOnBoard(db, ids.ana!, { teamId: ids.owls!, sprint, step: { is: "add", title, done: "" } }, false, soon);
      const { key } = (added as { page: Awaited<ReturnType<typeof board>> }).page.cards.find((card) => card.title === title)!;
      await stepOnBoard(db, ids.ana!, { teamId: ids.owls!, sprint, step: { is: "move", card: key, place: "backlog" } }, false, soon);
    };
    const versions = () => db.sprintBoard.findMany({ where: { teamId: ids.owls! }, orderBy: { sprint: "asc" }, select: { sprint: true, version: true } });
    await add(3, "For later");
    await add(2, "Another one");
    const before = await versions();
    expect(before.map(({ sprint }) => sprint)).toEqual([2, 3]);
    for (const sprint of [2, 3, 2, 3]) expect(await look(sprint)).toMatchObject(sprint === 2 ? { is: "list" } : { ok: false, message: expect.stringContaining("Look again") });
    expect(await versions()).toEqual(before);
    // Someone who asks for it gets the whole Backlog.
    expect(await look(3, false)).toMatchObject({ is: "list" });
    expect(await look(3)).toMatchObject({ is: "list" });
    expect(await look(2)).toMatchObject({ ok: false });
    // A teammate takes the Backlog while this page's look is on its way.
    let taken: unknown = null;
    const real = hub.fetcher;
    const busy = (async (path: string, init: RequestInit) => {
      if (taken === null) {
        taken = "on its way";
        await stepOnBoard(db, ids.ben!, { teamId: ids.owls!, sprint: 2, step: { is: "add", title: "One more", done: "" } }, false, soon);
        taken = await versions();
      }
      return real(path, init);
    }) as typeof fetch;
    expect(await makePublish(db, (await getPublisher(ENV, busy))!, ids.ana!, { teamId: ids.owls!, sprint: 3 }, soon, "BOARD", { byItself: true })).toMatchObject({ ok: false, message: expect.stringContaining("Look again") });
    expect(await versions()).toEqual(taken);
  });
  it("counts a look that the page does by itself, also when there's nothing to publish", async () => {
    const card = await newCard();
    await step({ is: "undo", card });
    const count = () => db.boardPublish.count({ where: { teamId: ids.owls! } });
    expect(await made()).toMatchObject({ id: "", rows: [] });
    expect(await count()).toBe(0);
    expect(await makePublish(db, await publisher(), ids.ana!, { teamId: ids.owls!, sprint: 2 }, now, "BOARD", { byItself: true })).toMatchObject({ is: "list", id: "", rows: [] });
    expect(await count()).toBe(1);
  });
  it("isn't for a list from before someone else's press, also when GitHub didn't say what became of that one", async () => {
    await newCard();
    const hers = await made();
    const { teamId, sprint, way, repoId, version, items, createdAt: looked, endsAt } = await db.boardPublish.findUniqueOrThrow({ where: { id: hers.id } });
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const issues = repo.issues;
    // GitHub doesn't list it yet.
    wait.mockImplementationOnce(async () => { repo.issues = issues.slice(0, 4); });
    expect(said((await press(hers.id)) as Published)).toEqual([["Photos", "unknown"]]);
    repo.issues = issues;
    // His page was still making its list during that press, so it was saved after it.
    const his = await db.boardPublish.create({ data: { teamId, sprint, way, repoId, version, items: items!, createdAt: looked, endsAt } });
    expect(await press(his.id, "ben", new Date(now.getTime() + 60_000))).toMatchObject({ ok: false, message: expect.stringContaining("Your team published since you looked") });
    // Also when that press began before his look, and was still going.
    const { createdAt } = await db.boardPublish.findUniqueOrThrow({ where: { id: his.id }, select: { createdAt: true } });
    await db.boardPublish.update({ where: { id: hers.id }, data: { startedAt: new Date(createdAt.getTime() - 1_000), beatAt: new Date(createdAt.getTime() + 500) } });
    expect(await press(his.id, "ben", new Date(now.getTime() + 60_000))).toMatchObject({ ok: false, message: expect.stringContaining("Your team published since you looked") });
    expect(repo.issues.filter(({ title }) => title === "Photos")).toHaveLength(1);
  });
  it("is only for someone on the team", async () => {
    await newCard();
    expect(await list("larry")).toBeNull();
    const { id } = await made();
    expect([await press(id, "larry"), await press("nothing")]).toEqual([null, null]);
    expect(hub.changes()).toEqual([]);
  });
});

describe("what ends it before the next change", () => {
  const ends = async (act: () => Promise<unknown> | void, why: string) => {
    for (const title of ["One", "Two"]) await newCard(title);
    const { id } = await made();
    let first = true;
    hub.state.before = () => { if (!first) throw new Error("A change went out after it ended."); first = false; };
    const real = hub.fetcher;
    let done = false;
    const spying = (async (path: string, init: RequestInit) => { const answer = await real(path, init); if (!done && init.method === "POST" && path.endsWith("/issues")) { done = true; await act(); } return answer; }) as typeof fetch;
    const result = (await runPublish(db, (await getPublisher(ENV, spying))!, { userId: ids.ana!, sessionId: `session-ana-${slug}`, roles: ["FELLOW"] }, id, { clock: () => now, wait })) as Published;
    expect(said(result)).toEqual([["One", "done"], ["Two", "skipped"]]);
    expect(result.rows[1]!.result.note).toContain(why);
    expect(hub.open.size).toBe(0);
  };
  it("they leave the team", () => ends(() => db.teamMember.updateMany({ where: { userId: ids.ana! }, data: { leftAt: now } }), "isn't open for you"));
  it("they sign out", () => ends(() => db.session.deleteMany({ where: { userId: ids.ana! } }), "signed out"));
  it("staff turn it off for the team", () => ends(() => db.team.update({ where: { id: ids.owls! }, data: { brainstorms: false } }), "isn't open for you"));
  it("another team with this repo gets a partner", () => ends(async () => {
    await db.partnerCohort.create({ data: { cohortId, userId: ids.pat! } });
    await db.teamPartner.create({ data: { teamId: ids.larks!, userId: ids.pat!, cohortId } });
  }, "EPL partner"));
  it("the repo becomes private", () => ends(() => { repo.private = true; }, "private"));
  it("the repo gets another name", () => ends(() => { repo.name = `${slug}/other`; }, "under the name"));
  it("another repo has the name now", () => ends(() => { repo.id = "someone-else"; }, "under the name"));
  it("GitHub asks to slow down, and then nobody on the team can go on for a while", async () => {
    for (const title of ["One", "Two"]) await newCard(title);
    hub.state.before = ({ body }) => (body?.title === "Two" ? { answer: new Response("{}", { status: 403, headers: { "retry-after": "120" } }) } : undefined);
    expect(said(await go())).toEqual([["One", "done"], ["Two", "skipped"]]);
    expect(await list("ben")).toMatchObject({ ok: false, message: expect.stringContaining("slow down") });
    expect(await list("ben", new Date(now.getTime() + 3 * 60_000))).not.toMatchObject({ ok: false, message: expect.stringContaining("slow down") });
  });
});

describe("whose issue it is", () => {
  const change = async (number: number) => step({ is: "edit", card: keyOf(number), rev: await revOf(keyOf(number)), title: "New title", text: "", size: null });
  it.each([
    ["has only another team's label", ["type: feature", "module: larks"]],
    ["has both teams' labels", [FEATURE, OWN, "module: larks"]],
    ["has no team's label", [FEATURE]],
  ])("leaves one alone that %s on GitHub now", async (_what, labels) => {
    await change(2);
    repo.issues[1]!.labels = [...labels];
    const { rows, left } = await made();
    expect([rows, left]).toMatchObject([[], [{ title: "Place details", why: expect.stringContaining("label") }]]);
  });
  it("looks again right before the change", async () => {
    await change(2);
    const { id } = await made();
    repo.issues[1]!.labels = [FEATURE, "module: larks"];
    expect(said((await press(id)) as Published)).toEqual([["Place details", "skipped"]]);
    expect(hub.changes()).toEqual([]);
  });
  it("keeps what a teammate changes on GitHub in the second between two changes", async () => {
    await step({ is: "edit", card: keyOf(1), rev: await revOf(keyOf(1)), title: "First", text: "", size: null });
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Place details", text: "More", size: null });
    const { id } = await made();
    wait.mockImplementationOnce(async () => { repo.issues[1]!.body = "A teammate's new words"; });
    expect(said((await press(id)) as Published).map(([, is]) => is)).toEqual(["done", "skipped"]);
    expect(repo.issues[1]!.body).toBe("A teammate's new words");
  });
  it("skips one that someone changed meanwhile, and says both", async () => {
    await change(2);
    const { id } = await made();
    repo.issues[1]!.title = "Someone's title";
    const { rows } = (await press(id)) as Published;
    expect(rows[0]!.result).toMatchObject({ is: "skipped", note: expect.stringMatching(/“Someone's title”.*“New title”/) });
    expect(repo.issues[1]!.title).toBe("Someone's title");
    // The plan is still on the board.
    expect((await board()).cards.find(({ number }) => number === 2)!.title).toBe("New title");
  });
  it("never changes a pull request", async () => {
    await change(2);
    repo.issues[1]!.pull = true;
    expect((await made()).left).toMatchObject([{ why: "That's a pull request." }]);
  });
  it("publishes nothing for a team without its own label in a shared repo, or with another team's", async () => {
    await newCard();
    for (const labels of [[], ["module: larks"]]) {
      await db.team.update({ where: { id: ids.owls! }, data: { repoLabels: labels } });
      expect(await list()).toMatchObject({ ok: false, message: expect.stringContaining("label") });
    }
    expect(hub.calls).toEqual([]);
  });
  it("asks GitHub whether the repo is public, whatever we kept", async () => {
    await newCard();
    repo.private = true;
    expect(await list()).toMatchObject({ ok: false, message: expect.stringContaining("private") });
    repo.private = false;
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
    expect((await made()).rows).toHaveLength(1);
  });
});

describe("an answer that gets lost", () => {
  it("is looked up by the mark, so there's never a second issue", async () => {
    await newCard();
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    expect(said(await go())).toEqual([["Photos", "done"]]);
    expect(repo.issues.filter(({ title }) => title === "Photos")).toHaveLength(1);
  });
  it("never makes a second issue for a card that someone renames meanwhile", async () => {
    const card = await newCard();
    await newCard("Second");
    await step({ is: "link", card: "d20002", by: card, on: true });
    const { id } = await made();
    // While the first issue is being made, a teammate gives the card another name and other words.
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    wait.mockImplementationOnce(async () => void (await step({ is: "edit", card, rev: 1, title: "Pictures", text: "It shows two", size: null }, "ben")));
    expect(said((await press(id)) as Published).map(([, is]) => is)).toEqual(["done", "done", "done"]);
    const cards = (await board()).cards.filter(({ title }) => ["Pictures", "Photos"].includes(title));
    // It's the issue now, with what the teammate changed.
    expect(cards).toMatchObject([{ title: "Pictures", number: 5 }]);
    const { rows } = await made();
    expect(rows.map(({ is, title }) => [is, title])).toEqual([["change", "Photos"]]);
    expect(rows[0]).toMatchObject({ does: ["New title: “Pictures”", "Adds words at the end"], text: expect.stringContaining("It shows two") });
    expect(repo.issues.filter(({ title }) => ["Pictures", "Photos"].includes(title))).toHaveLength(1);
  });
  it("says so when it can't tell, and finds it before the next list", async () => {
    await newCard();
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const issues = repo.issues;
    const { id } = await made();
    // GitHub doesn't list it yet.
    wait.mockImplementationOnce(async () => { repo.issues = issues.slice(0, 4); });
    const result = (await press(id)) as Published;
    expect(said(result)).toEqual([["Photos", "unknown"]]);
    repo.issues = issues;
    expect((await made()).rows).toEqual([]);
    expect((await board()).cards.find(({ title }) => title === "Photos")!.url).toContain("/issues/5");
  });
  it("on a change is settled by looking at the issue", async () => {
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "New title", text: "", size: null });
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    expect(said(await go())).toEqual([["Place details", "done"]]);
    // The board has it right away, and doesn't wait for GitHub's own event.
    expect((await board()).cards.find(({ key }) => key === keyOf(2))).toMatchObject({ title: "New title", changes: [] });
  });
  it("on added words is settled too, so they're never there twice", async () => {
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Place details", text: "Also at night", size: null });
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    expect(said(await go())).toEqual([["Place details", "done"]]);
    expect((await made()).rows).toEqual([]);
    expect(repo.issues[1]!.body.match(/Also at night/g)).toHaveLength(1);
    // The same words once more don't go out, and what the card waits for still does.
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Place details", text: "Also at night", size: null });
    await step({ is: "link", card: keyOf(2), by: keyOf(1), on: true });
    const { rows, left } = await made();
    expect([rows.map(({ is }) => is), left.map(({ title }) => title)]).toEqual([["link"], ["Place details"]]);
  });
  it("on a move keeps the place that a teammate gave it meanwhile", async () => {
    const place = { member: await member("ana"), week: 5 };
    await step({ is: "move", card: keyOf(2), place });
    const { id } = await made();
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    wait.mockImplementationOnce(async () => void (await step({ is: "move", card: keyOf(2), place: { ...place, week: 6 } }, "ben")));
    expect(said((await press(id)) as Published)).toEqual([["Place details", "done"]]);
    expect((await board()).cards.find(({ key }) => key === keyOf(2))).toMatchObject({ place: { ...place, week: 6 } });
  });
});

describe("what stays on the board", () => {
  it("is a card without a place, and words that can't go out", async () => {
    await step({ is: "add", title: "Someday", done: "" });
    await newCard("Ask around", "Ask @someone about it");
    const { rows, left } = await made();
    expect(rows).toEqual([]);
    expect(left).toMatchObject([{ title: "Someday", why: expect.stringContaining("no place") }, { title: "Ask around", why: expect.stringContaining("@") }]);
  });
  it("isn't the Backlog: that's an issue without a week or a person", async () => {
    await db.gitHubIssue.updateMany({ where: { repoId: repo.id, number: 2 }, data: { assigneeIds: [account("ana"), account("ben")] } });
    repo.issues[1]!.assignees = ["ana", "ben", "larry"].map((one) => ({ id: account(one), login: account(one) }));
    await step({ is: "add", title: "Someday", done: "Later" });
    await step({ is: "move", card: (await board()).cards.find(({ title }) => title === "Someday")!.key, place: "backlog" });
    for (const number of [1, 2]) await step({ is: "move", card: keyOf(number), place: "backlog" });
    const { rows, left, people } = await made();
    expect([left, people]).toEqual([[], []]);
    expect(rows.map(({ title, does }) => [title, does])).toEqual([["The label “carried over: sprint 1”", ["Makes it in the repo, and says about it: “Planned for that sprint and not done in it”"]], ["Someday", ["In the Backlog, without a milestone", `Labels: ${FEATURE}, ${OWN}`]], ["Old work", ["No milestone, so it's in the Backlog", "Label: carried over: sprint 1", "Takes ben off it", "For nobody yet"]], ["Place details", ["No milestone, so it's in the Backlog", "Takes ana and ben off it", "For nobody yet"]]]);
    expect(said(await go()).map(([, is]) => is)).toEqual(Array(4).fill("done"));
    expect(repo.issues.find(({ title }) => title === "Someday")).toMatchObject({ milestone: null, assignees: [], labels: [FEATURE, OWN] });
    expect(repo.issues[0]).toMatchObject({ milestone: null, assignees: [] });
    // Someone who isn't on the team stays.
    expect(repo.issues[1]).toMatchObject({ milestone: null, assignees: [{ login: account("larry") }] });
    expect((await board()).cards.map(({ title, place, changes }) => [title, place, changes]).sort()).toEqual([["Old work", "backlog", []], ["Place details", "backlog", []], ["Someday", "backlog", []]]);
  });
  it("sends a Backlog card that's kept with another sprint once", async () => {
    const { id: sectionId } = await db.section.findFirstOrThrow({ where: { cohortId } });
    await db.classSession.createMany({ data: [{ sectionId, week: 7, startsAt: at("03-27") }, { sectionId, week: 8, startsAt: at("04-03") }] });
    // Sprint 3 is open to plan just before the last class of Sprint 2.
    const soon = new Date(at("03-20").getTime() - 30 * 60_000);
    await stepOnBoard(db, ids.ana!, { teamId: ids.owls!, sprint: 3, step: { is: "add", title: "Someday", done: "" } }, false, soon);
    await stepOnBoard(db, ids.ana!, { teamId: ids.owls!, sprint: 3, step: { is: "move", card: "d30001", place: "backlog" } }, false, soon);
    expect(said(await go())).toEqual([["Someday", "done"]]);
    expect((await db.sprintBoard.findMany({ where: { teamId: ids.owls! }, orderBy: { sprint: "asc" }, select: { sprint: true, board: true } })).map(({ sprint, board: its }) => [sprint, (its as { drafts: unknown[] }).drafts.length])).toEqual([[2, 0], [3, 0]]);
    expect((await made()).rows).toEqual([]);
  });
  it("is what goes past a day's limit", async () => {
    await newCard();
    await db.boardPublish.create({ data: { teamId: ids.owls!, sprint: 2, repoId: repo.id, version: 0, items: [], sent: CHANGES_A_DAY, createdAt: now, startedAt: now, endedAt: now, endsAt: now } });
    expect(await list()).toMatchObject({ ok: false, message: expect.stringContaining("today") });
  });
  it("says when GitHub doesn't assign someone, and keeps asking", async () => {
    await newCard();
    repo.members = [];
    const { rows } = await go();
    expect(rows[0]!.result).toMatchObject({ is: "done", note: expect.stringContaining("didn't assign ben") });
    expect((await board()).cards.find(({ title }) => title === "Photos")!.changes).toEqual(["For ben"]);
  });
});

describe("work that wasn't done in time", () => {
  const finished = async () => isFinished((await loadRepoWork(db, [{ id: ids.owls!, repoUrl: `https://github.com/${repo.name}`, repoLabels: [OWN] }], new Date(0))).get(ids.owls!)!.plans.get(4));
  it.each([["moved on", { is: "move" as const }], ["closed as not planned", { is: "close" as const }]])("doesn't finish its week when it's %s", async (_how, how) => {
    // Another one of that week is done.
    await db.gitHubIssue.create({ data: { repoId: repo.id, number: 9, pull: false, title: "Done", labels: [FEATURE, OWN], milestone: 4, assigneeIds: [], openedAt: at("02-20"), closedAt: at("03-01"), changedAt: at("03-01") } });
    await db.gitHubMilestone.updateMany({ where: { repoId: repo.id, number: 4 }, data: { issues: 0 } });
    await step(how.is === "move" ? { is: "move", card: keyOf(1), place: { member: null, week: 5 } } : { is: "close", card: keyOf(1), on: true });
    expect(said(await go()).at(-1)).toEqual(["Old work", "done"]);
    await db.gitHubMilestone.updateMany({ where: { repoId: repo.id }, data: { issues: 0 } });
    expect(await finished()).toBe(false);
  });
});

it("shows the team how far a press is", async () => {
  await newCard();
  const before = await board("ben");
  let during: unknown = null;
  const real = hub.fetcher;
  const { id } = await made();
  const watching = (async (path: string, init: RequestInit) => { if (init.method === "POST" && path.endsWith("/issues")) during = await lookAtBoard(db, ids.ben!, { teamId: ids.owls!, sprint: 2, stamp: before.stamp }, false, now); return real(path, init); }) as typeof fetch;
  await runPublish(db, (await getPublisher(ENV, watching))!, { userId: ids.ana!, sessionId: `session-ana-${slug}`, roles: ["FELLOW"] }, id, { clock: () => now, wait });
  expect(during).toMatchObject({ is: "board", page: { publishing: { done: 0, all: 1 } } });
});

describe("the work that's picked on the plan", () => {
  const pick = (what: PickStep["step"], who = "ana", sprint = 2) => stepOnPick(db, ids[who]!, { teamId: ids.owls!, sprint, step: what }, now);
  const into = async (number: number, who: string | null, week = 5) => pick({ is: "move", card: keyOf(number), place: { member: who && (await member(who)), week } });
  const picks = async (who = "ana") => makePublish(db, await publisher(), ids[who]!, { teamId: ids.owls!, sprint: 2 }, now, "PICK");
  const listed = async () => { const answer = await picks(); if (!answer || !("rows" in answer)) throw new Error(JSON.stringify(answer)); return answer; };
  const page = (who = "ana") => loadPick(db, ids[who]!, { teamId: ids.owls!, sprint: 2 }, now);
  /** They don't have Brainstorm, and don't need it. */
  beforeEach(async () => void (await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: false } })));

  it("puts the week, the size and the person on GitHub, and nothing else", async () => {
    expect(await into(1, "ben", 6)).toMatchObject({ is: "pick", page: { cards: expect.arrayContaining([expect.objectContaining({ number: 1, spot: { member: await member("ben"), week: 6 }, left: 1, changed: true })]) } });
    await pick({ is: "size", card: keyOf(1), size: "small" });
    const seen = await listed();
    expect(seen.rows.map(({ is, title, does }) => [is, title, does])).toMatchObject([["label", "The label “size: small”", expect.anything()], ["milestone", "The milestone “Week 6”", expect.anything()], ["change", "Old work", ["Label: size: small", "Milestone: Week 6"]]]);
    expect(hub.changes()).toEqual([]);
    expect(said((await press(seen.id)) as Published).map(([, is]) => is)).toEqual(["done", "done", "done"]);
    // No label that it's left from Sprint 1, because nobody was told so here.
    expect(repo.issues[0]).toMatchObject({ title: "Old work", body: "Words of Old work", labels: [FEATURE, OWN, "size: small"], milestone: 6, assignees: [{ login: account("ben") }] });
    expect((await page())!.cards.every(({ changed }) => !changed)).toBe(true);
    expect(await db.auditLog.findMany({ where: { targetId: ids.owls! }, select: { action: true, metadata: true } })).toMatchObject([{ action: "team.work_published", metadata: { sprint: 2, made: 0, changed: 1 } }]);
  });
  it("doesn't offer what someone outside the team opened, until the team plans it", async () => {
    // The team has the repo alone, so nothing needs its label.
    await db.team.update({ where: { id: ids.larks! }, data: { repoUrl: null } });
    await db.team.update({ where: { id: ids.owls! }, data: { repoLabels: [] } });
    await db.gitHubIssue.createMany({ data: [[21, "a-stranger", null], [22, account("ben"), null], [23, "a-stranger", 5], [24, null, null]].map(([number, authorId, milestone]) => ({ repoId: repo.id, number: number as number, pull: false, title: `Issue ${number}`, labels: ["type: bug"], assigneeIds: [], authorId: authorId as string | null, milestone: milestone as number | null, changedAt: now })) });
    const offered = async () => (await page())!.cards.map(({ number }) => number).filter((number) => number > 20).sort();
    expect(await offered()).toEqual([22, 23, 24]);
    await into(21, null);
    expect(await offered()).toEqual([21, 22, 23, 24]);
  });
  it("leaves what's on the board in Brainstorm where it is", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await newCard();
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Better title", text: "More words", size: "large" });
    expect(await page()).toMatchObject({ cards: expect.arrayContaining([expect.objectContaining({ number: 2, title: "Place details", size: "large" })]) });
    const { id, rows } = await listed();
    expect(JSON.stringify(rows)).not.toMatch(/Photos|Better title|More words/);
    await press(id);
    expect(repo.issues.map(({ title }) => title)).toEqual(["Old work", "Place details", "Theirs", "A pull request"]);
    expect(repo.issues[1]).toMatchObject({ body: "Words of Place details", labels: [FEATURE, OWN, "size: large"] });
    expect((await board()).cards.map(({ title }) => title)).toEqual(expect.arrayContaining(["Photos", "Better title"]));
  });
  it("is only for the team, and only for its own issues, its people and its weeks", async () => {
    expect([await page("larry"), await into(2, "ana"), await pick({ is: "size", card: keyOf(2), size: "small" }, "larry"), await picks("pat")]).toMatchObject([null, { is: "pick" }, null, null]);
    for (const card of [keyOf(3), keyOf(4), keyOf(99), "elsewhere#2"]) expect(await pick({ is: "size", card, size: "small" })).toMatchObject({ ok: false });
    expect(await into(2, "larry")).toMatchObject({ ok: false });
    expect(await into(2, "ana", 7)).toMatchObject({ ok: false });
    expect(await pick({ is: "size", card: keyOf(2), size: "small" }, "ana", 1)).toBeNull();
    // Someone who left can't anymore.
    await db.teamMember.update({ where: { id: await member("ben") }, data: { leftAt: now } });
    expect([await page("ben"), await pick({ is: "size", card: keyOf(2), size: "small" }, "ben"), await picks("ben")]).toEqual([null, null, null]);
  });
  it("isn't there for a private repo, for one without the app, or for a partner's team", async () => {
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
    expect([await page(), await into(2, "ana")]).toEqual([null, null]);
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: false } });
    await db.team.update({ where: { id: ids.owls! }, data: { repoUrl: "https://github.com/someone/else" } });
    expect([await page(), await into(2, "ana")]).toEqual([null, null]);
    await db.team.update({ where: { id: ids.owls! }, data: { repoUrl: `https://github.com/${repo.name}` } });
    await into(2, "ben");
    const { id } = await listed();
    // The partner comes between the list and the press.
    await db.partnerCohort.create({ data: { userId: ids.pat!, cohortId } });
    await db.teamPartner.create({ data: { teamId: ids.owls!, userId: ids.pat!, cohortId } });
    expect([await page(), await into(2, "ana"), await picks(), await press(id)]).toEqual([null, null, null, null]);
    expect(hub.changes()).toEqual([]);
  });
  it("sends nothing from a list that isn't of the work anymore", async () => {
    await into(2, "ben");
    const { id } = await listed();
    await into(2, "ana", 6);
    expect(await press(id)).toMatchObject({ ok: false, message: expect.stringContaining("picked something else") });
    // And skips an issue that someone changed on GitHub meanwhile.
    const again = await listed();
    repo.issues[1]!.milestone = 4;
    expect(said((await press(again.id)) as Published)).toContainEqual(["Place details", "skipped"]);
    expect(repo.issues[1]).toMatchObject({ milestone: 4, assignees: [] });
  });
  it("stops halfway once it's switched off, and Brainstorm's own switch has no say in it", async () => {
    await into(2, "ben");
    await pick({ is: "size", card: keyOf(1), size: "small" });
    const { id } = await listed();
    off.add("brainstorm");
    wait.mockImplementationOnce(async () => void off.add("pick_work"));
    const result = (await press(id)) as Published;
    expect(said(result).map(([, is]) => is).slice(0, 2)).toEqual(["done", "skipped"]);
    expect(hub.changes()).toHaveLength(1);
  });
  it("finds an issue whose answer got lost in Brainstorm, also after a press here", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await newCard();
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const issues = repo.issues;
    const { id } = await made();
    // GitHub doesn't list it yet.
    wait.mockImplementationOnce(async () => { repo.issues = issues.slice(0, 4); });
    expect(said((await press(id)) as Published)).toEqual([["Photos", "unknown"]]);
    repo.issues = issues;
    await into(2, "ben");
    await press((await listed()).id);
    expect((await made()).rows.filter(({ is }) => is === "new")).toEqual([]);
    expect(repo.issues.filter(({ title }) => title === "Photos")).toHaveLength(1);
  });
});

describe("an issue that the team added here", () => {
  /** The team has the repo alone, so nothing needs its label, and only who opened an issue says whose it is. */
  beforeEach(async () => {
    await db.team.update({ where: { id: ids.larks! }, data: { repoUrl: null } });
    await db.team.update({ where: { id: ids.owls! }, data: { repoLabels: [], brainstorms: true } });
    repo.labels.push("type: bug");
  });
  const authorOf = async (title: string) => (await db.gitHubIssue.findFirstOrThrow({ where: { repoId: repo.id, title } })).authorId;
  const offered = async () => (await loadPick(db, ids.ben!, { teamId: ids.owls!, sprint: 2 }, now))!.cards.map(({ title }) => title);
  const fromOutside = async () => (await loadOwnSprints(db, ids.ana!, { sprint: 2, week: null }, now))[0]!.work!.backlog.filter(({ note }) => note === "From outside your team").map(({ title }) => title);
  /** What GitHub sends about it later. */
  const later = async (title: string, more: object = {}) => {
    const { number } = repo.issues.find((one) => one.title === title)!;
    const event = readEvent("issues", { action: "edited", installation: { id: RUN }, repository: { id: repo.id, full_name: repo.name, private: false }, issue: { number, title, labels: [{ name: "type: bug" }], milestone: null, assignees: [], closed_at: null, updated_at: new Date(Date.now() + 60_000).toISOString(), ...more } }, "practice");
    if (!event || event === "unreadable") throw new Error(String(event));
    await keepEvent(db, event);
  };

  it("is theirs to plan, from New issue and from a card in Brainstorm, and stays that", async () => {
    const list = await makeIssue(db, await publisher(), ids.ana!, { teamId: ids.owls!, title: "Free outlets", done: "", size: null, type: "type: bug", waitsFor: [] }, now);
    if (!list || !("rows" in list)) throw new Error(JSON.stringify(list));
    await press(list.id);
    await newCard();
    await press((await made()).id);
    expect([await authorOf("Free outlets"), await authorOf("Photos")]).toEqual([PLATFORM, PLATFORM]);
    // GitHub's next words about it name the app's own account, with and without which app that is, and then somebody else's.
    const bot = { id: "practice-app", type: "Bot" };
    for (const more of [{ user: bot, performed_via_github_app: { id: "practice" } }, { user: bot }, { user: { id: "a-stranger", type: "User" } }]) await later("Free outlets", more);
    expect(await authorOf("Free outlets")).toBe(PLATFORM);
    expect(await offered()).toEqual(expect.arrayContaining(["Free outlets", "Photos"]));
    expect(await fromOutside()).toEqual([]);
  });
  it("is known by GitHub's answer, also when an event came first that didn't say it", async () => {
    const [bot, name] = [{ id: "practice-app", type: "Bot" }, "Early"];
    repo.issues.push(issue(31, name));
    await later(name, { user: bot });
    expect([await authorOf(name), await fromOutside()]).toEqual(["practice-app", [name]]);
    await later(name, { user: bot, performed_via_github_app: { id: "practice" }, updated_at: "2020-01-01T00:00:00Z" });
    expect([await authorOf(name), await fromOutside()]).toEqual([PLATFORM, []]);
  });
  it("isn't one by another app, or by someone outside the team", async () => {
    for (const [number, title, more] of [[31, "A form", { user: { id: "another-bot", type: "Bot" }, performed_via_github_app: { id: "another" } }], [32, "A stranger", { user: { id: "a-stranger", type: "User" }, performed_via_github_app: { id: "practice" } }]] as const) {
      repo.issues.push(issue(number, title));
      await later(title, more);
    }
    expect([await authorOf("A form"), await authorOf("A stranger")]).toEqual(["another-bot", "a-stranger"]);
    expect(await offered()).not.toEqual(expect.arrayContaining(["A form"]));
    expect(await offered()).not.toEqual(expect.arrayContaining(["A stranger"]));
    expect((await fromOutside()).sort()).toEqual(["A form", "A stranger"]);
  });
});

describe("a new issue for the Backlog", () => {
  const words = (more: Partial<NewIssue> = {}): NewIssue => ({ teamId: ids.owls!, title: "Free outlets", done: "The map shows only rooms with one.", size: null, type: "type: bug", waitsFor: [], ...more });
  const ask = async (more: Partial<NewIssue> = {}, who = "ana", when = now) => makeIssue(db, await publisher(), ids[who]!, words(more), when);
  const listed = async (more: Partial<NewIssue> = {}) => { const answer = await ask(more); if (!answer || !("rows" in answer)) throw new Error(JSON.stringify(answer)); return answer; };
  const can = (who = "ana") => canAddIssue(db, { userId: ids[who]!, roles: ["FELLOW"] }, ids.owls!, now);
  /** They don't have Brainstorm, and don't need it. */
  beforeEach(async () => { await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: false } }); repo.labels.push("type: bug"); });

  it("puts exactly what they looked at on GitHub, and nothing of a board", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await newCard();
    const before = await db.sprintBoard.findMany({ where: { teamId: ids.owls! } });
    const { id, rows, people } = await listed({ waitsFor: [keyOf(2)] });
    expect(rows).toMatchObject([{ is: "new", title: "Free outlets", does: ["In the Backlog, without a milestone", `Labels: type: bug, ${OWN}`], text: expect.stringMatching(/^## Done when\n\nThe map shows only rooms with one\.\n\nAdded on CTP's platform \([0-9a-f]{16}\)$/) }, { is: "link", does: ["Blocked by “Place details”"] }]);
    expect([people, hub.changes()]).toEqual([[], []]);
    expect(said((await press(id)) as Published).map(([, is]) => is)).toEqual(["done", "done"]);
    expect(repo.issues.at(-1)).toMatchObject({ title: "Free outlets", body: rows[0]!.text, labels: ["type: bug", OWN], milestone: null, assignees: [] });
    expect(await db.sprintBoard.findMany({ where: { teamId: ids.owls! } })).toEqual(before);
    // The platform has it right away.
    expect((await loadPick(db, ids.ben!, { teamId: ids.owls!, sprint: 2 }, now))!.cards).toContainEqual(expect.objectContaining({ title: "Free outlets", spot: null, changed: false }));
    const [line, ...more] = await db.auditLog.findMany({ where: { targetId: ids.owls! }, select: { action: true, metadata: true } });
    expect([line, more]).toMatchObject([{ action: "team.issue_added", metadata: { made: 1, linked: 1, repo: repo.name } }, []]);
    expect(JSON.stringify(line)).not.toMatch(/outlets|sprint/);
    expect(JSON.stringify(await db.boardPublish.findUnique({ where: { id } }))).not.toMatch(/outlets|only rooms/);
    // One press for each list.
    expect(await press(id)).toMatchObject({ ok: false });
  });
  it("is for someone on the team now, in a public repo with the app and no partner, while it's on", async () => {
    expect([await can(), await can("larry"), await can("pat")]).toEqual([true, false, false]);
    expect(await loadNewIssue(db, ids.ana!, ids.owls!, now)).toMatchObject({ team: "owls", others: expect.arrayContaining([expect.objectContaining({ title: "Place details" })]) });
    expect([await loadNewIssue(db, ids.larry!, ids.owls!, now), await ask({}, "larry"), await ask({}, "pat")]).toEqual([null, null, null]);
    off.add("pick_work");
    expect(await can()).toBe(false);
    off.clear();
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
    expect([await can(), await loadNewIssue(db, ids.ana!, ids.owls!, now)]).toEqual([false, null]);
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: false } });
    // Private on GitHub, and the platform hasn't heard yet.
    repo.private = true;
    expect(await ask()).toMatchObject({ ok: false, message: expect.stringContaining("private") });
    repo.private = false;
    const { id } = await listed();
    await db.partnerCohort.create({ data: { userId: ids.pat!, cohortId } });
    await db.teamPartner.create({ data: { teamId: ids.owls!, userId: ids.pat!, cohortId } });
    expect([await can(), await ask(), await press(id)]).toEqual([false, null, null]);
    expect(hub.changes()).toEqual([]);
  });
  it("sends nothing once it's switched off, or a while later, and nobody else can press it", async () => {
    const { id } = await listed();
    expect(await press(id, "larry")).toBeNull();
    off.add("pick_work");
    expect(await press(id)).toMatchObject({ ok: false });
    off.clear();
    const old = (await ask({}, "ana", new Date(now.getTime() - GOOD_FOR - 1_000))) as PublishList;
    expect(await press(old.id)).toMatchObject({ ok: false, message: expect.stringContaining("a while ago") });
    expect(hub.changes()).toEqual([]);
  });
  it("only takes plain words, and an open issue that they can see to wait for", async () => {
    for (const [more, why] of [[{ title: "See www.example.com" }, "link"], [{ done: "Ask @someone" }, "@"], [{ done: "<b>Fast</b>" }, "HTML"], [{ waitsFor: ["elsewhere#2"] }, "isn't open"]] as const) expect(await ask({ ...more, waitsFor: "waitsFor" in more ? [...more.waitsFor] : [] })).toMatchObject({ ok: false, message: expect.stringContaining(why) });
    expect(await ask({ done: "I want to kill myself" })).toMatchObject({ is: "help" });
    expect(await db.boardPublish.count({ where: { teamId: ids.owls! } })).toBe(0);
  });
  it("isn't made twice when two of them looked at the same words", async () => {
    const first = await listed();
    const { teamId, sprint, way, repoId, version, items, createdAt, endsAt } = await db.boardPublish.findUniqueOrThrow({ where: { id: first.id } });
    expect(await press(first.id)).toMatchObject({ is: "published" });
    // A look or a press empties the others, so this one comes from someone who looked at the same moment.
    const second = await db.boardPublish.create({ data: { teamId, sprint, way, repoId, version, items: items!, createdAt, endsAt } });
    const made = await db.gitHubIssue.findFirstOrThrow({ where: { repoId: repo.id, title: "Free outlets" } });
    await db.gitHubIssue.update({ where: { repoId_number: { repoId: repo.id, number: made.number } }, data: { openedAt: now } });
    expect(await press(second.id)).toEqual({ ok: false, gone: false, message: `It's on GitHub already, as #${made.number}.` });
    expect(repo.issues.filter(({ title }) => title === "Free outlets")).toHaveLength(1);
  });
  it("isn't made twice when they send the same words again within the hour", async () => {
    await press((await listed()).id);
    const made = await db.gitHubIssue.findFirstOrThrow({ where: { repoId: repo.id, title: "Free outlets" } });
    const opened = (minutes: number) => db.gitHubIssue.update({ where: { repoId_number: { repoId: repo.id, number: made.number } }, data: { openedAt: new Date(now.getTime() - minutes * 60_000) } });
    await opened(5);
    expect(await ask()).toEqual({ ok: false, gone: false, message: `It's on GitHub already, as #${made.number}.` });
    expect(await ask({ title: "Free outlets here" })).toMatchObject({ is: "list" });
    await opened(61);
    expect(await ask()).toMatchObject({ is: "list" });
    expect(repo.issues.filter(({ title }) => title === "Free outlets")).toHaveLength(1);
  });
  it("isn't made from an older list when a teammate's press of the same title got no answer", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await newCard("Free outlets");
    const his = await listed();
    const { teamId, sprint, way, repoId, version, items, createdAt, endsAt } = await db.boardPublish.findUniqueOrThrow({ where: { id: his.id } });
    const hers = await made();
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const issues = repo.issues;
    wait.mockImplementationOnce(async () => { repo.issues = issues.slice(0, 4); });
    expect(said((await press(hers.id)) as Published)).toEqual([["Free outlets", "unknown"]]);
    repo.issues = issues;
    // His page was still making its list during that press.
    const late = await db.boardPublish.create({ data: { teamId, sprint, way, repoId, version, items: items!, createdAt, endsAt } });
    expect(await press(late.id, "ben", new Date(now.getTime() + 60_000))).toMatchObject({ ok: false, message: expect.stringContaining("Your team published since you looked") });
    expect(repo.issues.filter(({ title }) => title === "Free outlets")).toHaveLength(1);
  });
  it("is made once, also when GitHub's answer got lost", async () => {
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const issues = repo.issues;
    const { id } = await listed();
    wait.mockImplementationOnce(async () => { repo.issues = issues.slice(0, 4); });
    expect(said((await press(id)) as Published)).toEqual([["Free outlets", "unknown"]]);
    repo.issues = issues;
    // The next list of any kind finds it.
    await listed({ title: "Something else" });
    expect(await db.gitHubIssue.count({ where: { repoId: repo.id, title: "Free outlets" } })).toBe(1);
    expect(repo.issues.filter(({ title }) => title === "Free outlets")).toHaveLength(1);
  });
});

describe("everything in a repo that teams share", () => {
  /** An issue on GitHub that the platform knows. Ana opened it, and no team has it. */
  const add = async (number: number, title: string, more: Partial<PracticeIssue> = {}, kept: { authorId?: string | null } = {}) => {
    const one = issue(number, title, { labels: [FEATURE], milestone: null, ...more });
    repo.issues.push(one);
    await db.gitHubIssue.create({ data: { repoId: repo.id, number, pull: one.pull, title, labels: one.labels, milestone: one.milestone, assigneeIds: one.assignees.map(({ id }) => id), authorId: account("ana"), openedAt: at("02-20"), closedAt: one.state === "closed" ? at("03-01") : null, changedAt: new Date("2020-01-01"), ...kept } });
  };
  const all = (who = "ana", team = "owls", fromTeams = false) => loadShared(db, ids[who]!, ids[team]!, now, fromTeams);
  const look = async (number: number, who = "ana", when = now) => makeTake(db, await publisher(), { userId: ids[who]!, roles: ["FELLOW"] }, { teamId: ids[who === "larry" ? "larks" : "owls"]!, number }, when);
  const listed = async (number: number, who = "ana", when = now) => { const answer = await look(number, who, when); if (!answer || !("rows" in answer)) throw new Error(JSON.stringify(answer)); return answer; };
  const why = async (number: number) => { const answer = await look(number); return answer && "ok" in answer ? answer.message : answer; };
  const result = (answer: Awaited<ReturnType<typeof press>>) => { if (!answer || !("rows" in answer)) throw new Error(JSON.stringify(answer)); return answer.rows[0]!.result; };
  const onGitHub = (number: number) => repo.issues.find((one) => one.number === number)!;
  beforeEach(async () => { await db.team.updateMany({ where: { cohortId }, data: { brainstorms: false } }); await add(5, "Saved rooms"); });

  it("says which team has an issue, and who, to someone on one of the teams", async () => {
    await add(6, "Taken", { assignees: [{ id: account("larry"), login: account("larry") }], labels: ["module: larks"] });
    await add(7, "From someone we don't know", {}, { authorId: "a-stranger" });
    const page = (await all())!;
    expect(page).toMatchObject({ team: "owls", teams: [{ name: "larks" }, { name: "owls" }], more: 1, nobody: [{ number: 5, teams: [], free: true }, { number: 3, teams: [{ name: "larks" }], free: false }, { number: 2, teams: [{ name: "owls" }], free: false }], someone: [{ number: 6 }, { number: 1 }] });
    expect(page.someone.map(({ number, who }) => [number, who])).toEqual([[6, { names: [account("larry")], more: false }], [1, { names: [account("ben")], more: false }]]);
    expect(page.nobody.every(({ who }) => who.names.length === 0 && !who.more)).toBe(true);
    // Not who opened one, and no number of an account.
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`${account("ana")}|assign|author|accountId`));
    expect((await all("larry", "larks"))!.nobody.map(({ number, free }) => [number, free])).toEqual([[5, true], [2, false], [3, false]]);
    expect([await all("larry"), await all("pat")]).toEqual([null, null]);
    await db.teamMember.updateMany({ where: { userId: ids.ben! }, data: { leftAt: now } });
    expect(await all("ben")).toBeNull();
  });
  it("isn't there for a private repo, one that we don't know about, a partner's, or a team that has its repo alone", async () => {
    for (const isPrivate of [true, null]) {
      await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: isPrivate } });
      expect([await all(), await look(5)]).toEqual([null, expect.objectContaining({ ok: false })]);
    }
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: false } });
    await db.partnerCohort.create({ data: { userId: ids.pat!, cohortId } });
    await db.teamPartner.create({ data: { teamId: ids.larks!, userId: ids.pat!, cohortId } });
    expect([await all(), await look(5)]).toEqual([null, expect.objectContaining({ ok: false })]);
    await db.teamPartner.deleteMany({ where: { teamId: ids.larks! } });
    await db.team.update({ where: { id: ids.larks! }, data: { repoUrl: "https://github.com/example/elsewhere" } });
    expect([await all(), await why(5)]).toEqual([null, "Your team doesn't share its repo with another team now."]);
    expect(hub.changes()).toEqual([]);
  });
  it("lets a team take one that nobody has: it adds the label and the one who asked, and changes nothing else", async () => {
    const { id, rows, people } = await listed(5);
    expect([rows, people]).toMatchObject([[{ is: "take", title: "Saved rooms", does: [`Label: ${OWN}`, "Assigned to ana"] }], ["ana"]]);
    expect(hub.changes()).toEqual([]);
    expect(result(await press(id))).toEqual({ is: "done", number: 5, url: expect.stringContaining("/issues/5") });
    expect(hub.changes().map(({ method, path, body }) => [method, path.replace(/^.*\/issues/, ""), body])).toEqual([["POST", "/5/labels", { labels: [OWN] }], ["POST", "/5/assignees", { assignees: [account("ana")] }]]);
    expect(onGitHub(5)).toMatchObject({ labels: [FEATURE, OWN], assignees: [{ id: account("ana") }], title: "Saved rooms", milestone: null });
    // The pages have it right away, and it's theirs to plan.
    expect((await all())!.someone.map(({ number }) => number)).toContain(5);
    expect((await loadPick(db, ids.ben!, { teamId: ids.owls!, sprint: 2 }, now))!.cards.map(({ number }) => number)).toContain(5);
    const kept = await db.boardPublish.findUniqueOrThrow({ where: { id } });
    expect([kept.sent, JSON.stringify(kept.items)]).toEqual([2, expect.not.stringMatching(/Saved|ana/)]);
    expect(await db.auditLog.findMany({ where: { targetId: ids.owls! }, select: { action: true, metadata: true } })).toEqual([{ action: "team.issue_taken", metadata: { cohortId, team: "owls", track: "WEB_DEV", repo: repo.name, number: 5 } }]);
    expect(await db.issueTake.count({ where: { repoId: repo.id } })).toBe(0);
    expect(await press(id)).toMatchObject({ ok: false });
  });
  it("only gives out what's free on GitHub right now", async () => {
    const larry = { id: account("larry"), login: account("larry") };
    await add(10, "Assigned", { assignees: [larry] });
    await add(11, "Being worked on", { labels: ["status: in progress"] });
    await add(12, "Closed", { state: "closed" });
    await add(13, "A pull request", { pull: true });
    await add(14, "A stranger's", { labels: [FEATURE] }, { authorId: "a-stranger" });
    await add(15, "Nobody knows whose", {}, { authorId: null });
    await add(16, "A stranger's with a week", { milestone: 5 }, { authorId: "a-stranger" });
    // A team of an earlier year had the repo too.
    const old = await db.cohort.create({ data: { name: `${slug}-before`, endsOn: at("01-10"), ...twoSemesters(`${slug}-before`, { FALL: "2092-09-01", SPRING: "2093-01-25" }) } });
    slugs.push(`${slug}-before`);
    await db.team.create({ data: { cohortId: old.id, semesterId: `${slug}-before:spring`, track: "WEB_DEV", name: "old", repoUrl: `https://github.com/${repo.name}`, repoLabels: ["module: old"] } });
    await add(17, "An earlier team's", { labels: ["Module: Old"] });
    expect([await why(3), await why(2), await why(17)]).toEqual(["This one can't be taken now. Ask larks.", ...Array(2).fill("A team has it already.")]);
    expect([await why(10), await why(11)]).toEqual(Array(2).fill("Someone has it already."));
    expect([await why(12), await why(13), await why(99)]).toEqual(["It's closed on GitHub.", "That's a pull request.", "We can't find it on GitHub now."]);
    for (const number of [14, 15]) expect(await why(number)).toMatch(/^Nobody on your teams or on CTP staff opened it/);
    expect(await listed(16)).toMatchObject({ is: "list" });
    expect((await all())!.nobody.filter(({ free }) => free).map(({ number }) => number)).toEqual([5, 16]);
    // A team without a label could have any of them.
    await db.team.update({ where: { id: ids.larks! }, data: { repoLabels: [] } });
    expect(await why(5)).toMatch(/no label of its own/);
    expect(hub.changes()).toEqual([]);
  });
  it("is for someone on the team, while it's on, for whoever looked, and for a while", async () => {
    const { id } = await listed(5);
    expect([await look(5, "pat"), await press(id, "larry")]).toEqual([null, null]);
    expect(await press(id, "ben")).toMatchObject({ ok: false, message: expect.stringContaining("Someone else looked") });
    off.add("pick_work");
    expect(await press(id)).toMatchObject({ ok: false });
    off.clear();
    const old = await listed(5, "ana", new Date(now.getTime() - GOOD_FOR - 1_000));
    expect(await press(old.id)).toMatchObject({ ok: false, message: expect.stringContaining("a while ago") });
    const before = await listed(5);
    await db.team.update({ where: { id: ids.owls! }, data: { repoLabels: ["module: night"] } });
    expect(result(await press(before.id))).toEqual({ is: "skipped", note: "Your team has another label now. Look at it again." });
    await db.team.update({ where: { id: ids.owls! }, data: { repoLabels: [OWN] } });
    repo.labels = repo.labels.filter((label) => label !== OWN);
    expect(await why(5)).toMatch(/doesn't have your team's label/);
    expect(hub.changes()).toEqual([]);
  });
  it("has one that a team added here, once no team has its label anymore", async () => {
    await add(6, "Added here", {}, { authorId: PLATFORM });
    await add(7, "By another app", {}, { authorId: "another-bot" });
    expect((await all())!.nobody.filter(({ number }) => number > 5).map(({ number, free }) => [number, free])).toEqual([[6, true]]);
    expect(result(await press((await listed(6)).id)).is).toBe("done");
  });
  it("names only people who are on one of the teams now, by the account they signed in with", async () => {
    const stranger = { id: "a-stranger", login: "their-name-on-github" };
    await add(6, "For two", { labels: ["module: larks"], assignees: [{ id: account("larry"), login: account("larry") }, stranger] });
    const who = async (reader = "ana") => (await all(reader))!.someone.find(({ number }) => number === 6)!.who;
    const [named, nobodyWeKnow] = [{ names: [account("larry")], more: true }, { names: [], more: true }];
    expect(await who()).toEqual(named);
    expect(JSON.stringify(await all())).not.toContain(stranger.login);
    // Pat has an account here, and is on none of the teams.
    await db.account.create({ data: { userId: ids.pat!, providerId: "github", accountId: stranger.id } });
    expect(await who()).toEqual(named);
    // Larry left the team, then dropped out, then has no account here anymore.
    const larrys = { teamId: ids.larks!, userId: ids.larry! };
    await db.teamMember.updateMany({ where: larrys, data: { leftAt: now } });
    expect(await who()).toEqual(nobodyWeKnow);
    await db.teamMember.updateMany({ where: larrys, data: { leftAt: null } });
    await db.cohortMembership.updateMany({ where: { userId: ids.larry!, cohortId }, data: { droppedAt: now } });
    expect(await who()).toEqual(nobodyWeKnow);
    await db.cohortMembership.updateMany({ where: { userId: ids.larry!, cohortId }, data: { droppedAt: null } });
    expect(await who()).toEqual(named);
    await db.account.deleteMany({ where: { userId: ids.larry! } });
    expect(await who()).toEqual(nobodyWeKnow);
    // Nobody reads it once the repo is private.
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
    expect(await all()).toBeNull();
  });
  it("goes to one of two teams", async () => {
    const [ours, theirs] = [await listed(5), await listed(5, "larry")];
    // They press while the first one is still at it.
    let second: Awaited<ReturnType<typeof press>> = null;
    wait.mockImplementationOnce(async () => { second = await press(theirs.id, "larry"); });
    expect(result(await press(ours.id)).is).toBe("done");
    expect(result(second)).toEqual({ is: "skipped", note: "Another team is taking it right now. Look again in two minutes." });
    expect(onGitHub(5).labels).toEqual([FEATURE, OWN]);
    expect(await look(5, "larry")).toMatchObject({ ok: false, message: "This one can't be taken now. Ask owls." });
    // One that stopped halfway holds nobody up for long.
    await add(6, "Next");
    await db.issueTake.create({ data: { repoId: repo.id, number: 6, teamId: ids.larks!, startedAt: new Date(now.getTime() - 60_000) } });
    expect(result(await press((await listed(6)).id)).is).toBe("skipped");
    await db.issueTake.updateMany({ where: { number: 6 }, data: { startedAt: new Date(now.getTime() - 91_000) } });
    expect(result(await press((await listed(6)).id)).is).toBe("done");
  });
  it("looks at GitHub again before the label, and stops when another team's label is there after it", async () => {
    const { id } = await listed(5);
    onGitHub(5).assignees = [{ id: account("larry"), login: account("larry") }];
    expect(result(await press(id))).toEqual({ is: "skipped", note: "Someone has it already." });
    expect(hub.changes()).toEqual([]);
    onGitHub(5).assignees = [];
    const again = await listed(5);
    hub.state.before = () => { hub.state.before = null; onGitHub(5).labels.push("module: larks"); };
    expect(result(await press(again.id))).toMatchObject({ is: "unknown", note: expect.stringContaining("has both now, and nobody was assigned") });
    expect(onGitHub(5)).toMatchObject({ labels: [FEATURE, "module: larks", OWN], assignees: [] });
  });
  it("looks once when GitHub's answer gets lost", async () => {
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    expect(result(await press((await listed(5)).id)).is).toBe("done");
    expect(onGitHub(5)).toMatchObject({ labels: [FEATURE, OWN], assignees: [{ id: account("ana") }] });
    await add(6, "Next");
    hub.state.before = () => { hub.state.before = null; return { lose: true }; };
    const labels = onGitHub(6).labels;
    // It didn't get there.
    wait.mockImplementationOnce(async () => { onGitHub(6).labels = labels; });
    expect(result(await press((await listed(6)).id)).is).toBe("unknown");
    expect(onGitHub(6).assignees).toEqual([]);
  });
  it("is the team's when GitHub can't assign someone, or when they leave in between", async () => {
    repo.members = [];
    expect(result(await press((await listed(5)).id))).toMatchObject({ is: "done", note: expect.stringContaining("Assign yourself there") });
    repo.members = null;
    await add(6, "Next");
    const { id } = await listed(6);
    wait.mockImplementationOnce(async () => void (await db.teamMember.updateMany({ where: { userId: ids.ana! }, data: { leftAt: now } })));
    expect(result(await press(id))).toMatchObject({ is: "done", note: expect.stringContaining("Assign yourself there") });
    expect([onGitHub(6).labels, onGitHub(6).assignees]).toEqual([[FEATURE, OWN], []]);
  });
  it(`gives a team ${TAKES_A_DAY} a day`, async () => {
    for (let number = 20; number <= 20 + TAKES_A_DAY; number++) await add(number, `Issue ${number}`);
    for (let number = 20; number < 20 + TAKES_A_DAY; number++) expect(result(await press((await listed(number)).id)).is).toBe("done");
    expect(await why(20 + TAKES_A_DAY)).toMatch(/It can take more tomorrow/);
    // Someone who looked at the same moment as the last one still has a list.
    const late = await db.boardPublish.create({ data: { teamId: ids.owls!, sprint: 0, way: "TAKE", repoId: repo.id, version: 0, createdAt: now, endsAt: now, items: [{ is: "take", card: keyOf(20 + TAKES_A_DAY), number: 20 + TAKES_A_DAY, title: "Late", team: "owls", label: OWN, who: { member: await member("ana"), name: "ana", accountId: account("ana") }, from: null, result: { is: "waiting" } }] } });
    expect(await press(late.id)).toMatchObject({ ok: false, message: expect.stringContaining("It can take more tomorrow") });
    expect(onGitHub(20 + TAKES_A_DAY).labels).toEqual([FEATURE]);
    expect((await listed(5, "larry")).rows).toHaveLength(1);
  });

  describe("one that another team of the app has", () => {
    const THEIRS = "module: larks";
    const NO = "This one can't be taken now. Ask larks.";
    let sharedId = "";
    const connect = (...names: string[]) => db.sharedProjectTeam.createMany({ data: names.map((name) => ({ sharedId, teamId: ids[name]!, semesterId: `${slug}:spring`, app: true })) });
    const LATER = new Date(now.getTime() + 2 * 60_000);
    const labelsOf = (number: number) => [...onGitHub(number).labels].sort();
    const [MOVED, HAD, BOTH] = [[FEATURE, OWN], [FEATURE, THEIRS], [FEATURE, OWN, THEIRS]].map((labels) => [...labels].sort());
    const moves = async (who = "ana", team = "owls") => (await all(who, team, true))!.nobody.filter((one) => one.moves).map(({ number }) => number);
    const hers = (at_ = now) => takenFromTeam(db, { id: ids.larks!, repoUrl: `https://github.com/${repo.name}`, repoLabels: [THEIRS] }, at_);
    const boardOf = (sprint: number, board: object, endsAt = at("03-20")) => db.sprintBoard.create({ data: { teamId: ids.larks!, sprint, board, endsAt, updatedAt: now } });
    const EMPTY = { next: 1, drafts: [], changes: {}, suggestions: [], skipped: [] };
    beforeEach(async () => {
      sharedId = (await db.sharedProject.create({ data: { cohortId, semesterId: `${slug}:spring`, name: "Campus", about: "One map" } })).id;
      await connect("owls", "larks");
      await add(30, "Rooms", { labels: [FEATURE, THEIRS] });
    });

    it("moves by its label: ours goes on, theirs comes off, and then the one who asked is on it", async () => {
      expect(await moves()).toEqual([30]);
      const { id, rows } = await listed(30);
      expect(rows).toMatchObject([{ from: "larks", does: [`Label: ${OWN}`, `Takes the label ${THEIRS} off it`, "Assigned to ana"] }]);
      expect(hub.changes()).toEqual([]);
      expect(result(await press(id))).toEqual({ is: "done", number: 30, url: expect.stringContaining("/issues/30") });
      expect(hub.changes().map(({ method, path, body }) => [method, decodeURIComponent(path.replace(/^.*\/issues/, "")), body])).toEqual([["POST", "/30/labels", { labels: [OWN] }], ["DELETE", `/30/labels/${THEIRS}`, null], ["POST", "/30/assignees", { assignees: [account("ana")] }]]);
      expect(onGitHub(30)).toMatchObject({ labels: [FEATURE, OWN], assignees: [{ id: account("ana") }], milestone: null });
      expect((await db.boardPublish.findUniqueOrThrow({ where: { id } })).sent).toBe(3);
      expect(await moves()).toEqual([]);
      // The staff of both teams' tracks can read it, and it has no title.
      expect(await db.auditLog.findMany({ where: { targetId: ids.owls! }, select: { action: true, metadata: true, scopes: true } })).toMatchObject([{ action: "team.issue_taken", metadata: { team: "owls", from: "larks", repo: repo.name, number: 30 }, scopes: expect.arrayContaining(["track:WEB_DEV"]) }]);
    });
    it("shows the other team which team took it and who has it, until its next sprint starts", async () => {
      await press((await listed(30)).id);
      const seen = [{ number: 30, title: "Rooms", url: expect.stringContaining("/issues/30"), by: "owls", who: { names: [account("ana")], more: false }, at: now.toISOString() }];
      expect(await hers()).toEqual(seen);
      // It's who has it now, and not who took it.
      const has = (assigneeIds: string[]) => db.gitHubIssue.update({ where: { repoId_number: { repoId: repo.id, number: 30 } }, data: { assigneeIds } });
      await has([account("ben")]);
      expect(await hers()).toEqual([{ ...seen[0], who: { names: [account("ben")], more: false } }]);
      await has([]);
      expect(await hers()).toEqual([{ ...seen[0], who: { names: [], more: false } }]);
      await has([account("ana")]);
      // The team that took it went on with another repo, so nobody is known by name here. Someone still has it.
      const owlsHave = (repoUrl: string) => db.team.update({ where: { id: ids.owls! }, data: { repoUrl } });
      await owlsHave("https://github.com/someone/else");
      expect(await hers()).toEqual([{ ...seen[0], who: { names: [], more: true } }]);
      await owlsHave(`https://github.com/${repo.name}`);
      expect((await loadOwnSprints(db, ids.larry!, { sprint: null, week: null }, now)).map(({ taken }) => taken)).toEqual([seen]);
      expect((await loadOwnSprints(db, ids.ana!, { sprint: null, week: null }, now)).map(({ taken }) => taken)).toEqual([[]]);
      expect(await hers(at("03-20"))).toEqual([]);
      // It isn't gone once they have it again.
      await db.gitHubIssue.update({ where: { repoId_number: { repoId: repo.id, number: 30 } }, data: { labels: [THEIRS] } });
      expect(await hers()).toEqual([]);
      await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
      expect(await hers()).toEqual([]);
    });
    it("says which of their open issues wait for it on GitHub", async () => {
      await add(31, "Room alerts", { labels: [FEATURE, THEIRS] });
      await add(32, "Closed", { labels: [THEIRS], state: "closed" });
      await db.gitHubBlock.createMany({ data: [31, 32, 2].map((number) => ({ repoId: repo.id, number, byRepoId: repo.id, byNumber: 30 })) });
      const { id, rows } = await listed(30);
      expect(rows[0]!.waits).toEqual(["Room alerts"]);
      expect(result(await press(id)).is).toBe("done");
      expect(JSON.stringify((await db.boardPublish.findUniqueOrThrow({ where: { id } })).items)).not.toMatch(/Room/);
    });
    it("stays with its team when that may still need it, and never says why", async () => {
      const larry = { id: account("larry"), login: account("larry") };
      await add(31, "With a week", { labels: [THEIRS], milestone: 5 });
      await add(32, "Someone is on it", { labels: [THEIRS], assignees: [larry] });
      await add(33, "Started", { labels: [THEIRS, "Status: Doing"] });
      await add(34, "Carried", { labels: [THEIRS, "carried over: sprint 1"] });
      await add(35, "Of a third part", { labels: [THEIRS, "module: search"] });
      await add(36, "A stranger's", { labels: [THEIRS] }, { authorId: "a-stranger" });
      await add(37, "A minute old", { labels: [THEIRS] });
      await add(38, "Left from a week", { labels: [THEIRS] });
      await add(39, "Being closed", { labels: [THEIRS] });
      await add(40, "The pull request", { labels: [THEIRS], pull: true });
      await add(41, "Closed", { labels: [THEIRS], state: "closed" });
      const keep = (number: number, data: object) => db.gitHubIssue.update({ where: { repoId_number: { repoId: repo.id, number } }, data });
      await keep(37, { openedAt: new Date(now.getTime() - 60_000) });
      await keep(38, { leftWeeks: [4] });
      await keep(40, { closing: [39] });
      expect(await moves()).toEqual([30]);
      for (let number = 31; number <= 41; number++) expect([number, await why(number)]).toEqual([number, NO]);
      expect(JSON.stringify(await all("ana", "owls", true))).not.toMatch(/held|leftWeeks|openedAt|milestone|author|assign/);
      expect(hub.changes()).toEqual([]);
    });
    it("stays when they planned something with it here, or are sending something", async () => {
      const held = async () => expect([await moves(), await why(30)]).toEqual([[], NO]);
      await boardOf(2, { ...EMPTY, changes: { [keyOf(30)]: { size: "small" } } });
      await held();
      await db.sprintBoard.updateMany({ where: { teamId: ids.larks! }, data: { board: { ...EMPTY, changes: { [keyOf(3)]: { blockedBy: [keyOf(30)] } } } } });
      await held();
      await db.sprintBoard.deleteMany({ where: { teamId: ids.larks! } });
      await boardOf(3, { ...EMPTY, drafts: [{ id: 1, title: "Next", done: "", type: "type: feature", size: null, place: null, blockedBy: [keyOf(30)], rev: 1 }] }, at("04-03"));
      await held();
      await db.sprintBoard.deleteMany({ where: { teamId: ids.larks! } });
      await db.boardPublish.create({ data: { teamId: ids.larks!, sprint: 2, repoId: repo.id, version: 1, items: [], createdAt: now, startedAt: now, beatAt: now, endsAt: at("03-20") } });
      await held();
      await db.boardPublish.deleteMany({ where: { teamId: ids.larks! } });
      expect(await moves()).toEqual([30]);
      expect(hub.changes()).toEqual([]);
    });
    it("only moves between teams of one app, with this on", async () => {
      off.add("take_from_team");
      expect(await why(30)).toBe("A team has it already.");
      off.clear();
      await db.sharedProjectTeam.updateMany({ where: { teamId: ids.larks! }, data: { app: null } });
      await db.sharedProject.updateMany({ where: { cohortId }, data: { kind: "HELP" } });
      expect([await moves(), await why(30)]).toEqual([[], NO]);
      await db.sharedProjectTeam.deleteMany({ where: { teamId: ids.larks! } });
      expect([await moves(), await why(30)]).toEqual([[], NO]);
      expect(hub.changes()).toEqual([]);
    });
    it("changes nothing when something is different by the press", async () => {
      const changes: [string, () => Promise<unknown> | void, () => Promise<unknown> | void][] = [
        ["they plan it", () => boardOf(2, { ...EMPTY, changes: { [keyOf(30)]: { size: "small" } } }), () => db.sprintBoard.deleteMany({ where: { teamId: ids.larks! } })],
        ["it has a person", () => { onGitHub(30).assignees = [{ id: account("larry"), login: account("larry") }]; }, () => { onGitHub(30).assignees = []; }],
        ["it has a week", () => { onGitHub(30).milestone = 5; }, () => { onGitHub(30).milestone = null; }],
        ["it has another label", () => { onGitHub(30).labels.push("status: doing"); }, () => { onGitHub(30).labels.pop(); }],
        ["it's off", () => void off.add("take_from_team"), () => off.clear()],
        ["they aren't connected anymore", () => db.sharedProjectTeam.deleteMany({ where: { teamId: ids.larks! } }), () => connect("larks")],
        ["our team has another label", () => db.team.update({ where: { id: ids.owls! }, data: { repoLabels: ["module: night"] } }), () => db.team.update({ where: { id: ids.owls! }, data: { repoLabels: [OWN] } })],
        ["they plan somewhere else", () => db.team.update({ where: { id: ids.larks! }, data: { plansHere: false } }), () => db.team.update({ where: { id: ids.larks! }, data: { plansHere: true } })],
      ];
      for (const [what, change, back] of changes) {
        const { id } = await listed(30);
        await change();
        expect([what, result(await press(id)).is, labelsOf(30).filter((label) => label === OWN)]).toEqual([what, "skipped", []]);
        await back();
      }
      expect(hub.changes()).toEqual([]);
      expect(await db.issueTake.count({ where: { repoId: repo.id } })).toBe(0);
    });
    it("takes our label off again when something is there after it", async () => {
      const after: ((one: PracticeIssue) => void)[] = [(one) => one.labels.push("status: doing"), (one) => { one.assignees = [{ id: account("larry"), login: account("larry") }]; }, (one) => { one.milestone = 5; }];
      for (const [index, change] of after.entries()) {
        const number = 50 + index;
        await add(number, `Issue ${number}`, { labels: [FEATURE, THEIRS] });
        const { id } = await listed(number);
        hub.state.before = () => { hub.state.before = null; change(onGitHub(number)); };
        expect(result(await press(id))).toEqual({ is: "skipped", note: NO });
        expect(onGitHub(number).labels).toContain(THEIRS);
        expect(onGitHub(number).labels).not.toContain(OWN);
      }
      expect([await db.issueTake.count({ where: { repoId: repo.id } }), await hers()]).toEqual([0, []]);
    });
    it("stops between the two labels when something doesn't hold anymore", async () => {
      const between: [() => Promise<unknown> | void, () => Promise<unknown> | void][] = [
        [() => void off.add("take_from_team"), () => off.clear()],
        [() => db.sharedProjectTeam.deleteMany({ where: { teamId: ids.larks! } }), () => connect("larks")],
        [() => db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } }), () => db.gitHubRepo.update({ where: { id: repo.id }, data: { private: false } })],
        [() => db.teamMember.updateMany({ where: { userId: ids.ana! }, data: { leftAt: now } }), () => db.teamMember.updateMany({ where: { userId: ids.ana! }, data: { leftAt: null } })],
      ];
      for (const [change, back] of between) {
        const { id } = await listed(30);
        wait.mockImplementationOnce(async () => void (await change()));
        expect(result(await press(id)).is).toBe("skipped");
        expect(labelsOf(30)).toEqual(HAD);
        await back();
        await db.boardPublish.deleteMany({ where: { teamId: ids.owls! } });
      }
    });
    it("leaves a label alone that someone adds meanwhile", async () => {
      const { id } = await listed(30);
      wait.mockImplementationOnce(async () => void onGitHub(30).labels.push("size: small"));
      expect(result(await press(id)).is).toBe("done");
      expect(labelsOf(30)).toEqual([...MOVED!, "size: small"].sort());
    });
    it("can't be planned while it moves, by either team", async () => {
      await db.team.updateMany({ where: { cohortId }, data: { brainstorms: true } });
      const plan = async (who: string) => stepOnBoard(db, ids[who]!, { teamId: ids[who === "larry" ? "larks" : "owls"]!, sprint: 2, step: { is: "move", card: keyOf(30), place: { member: null, week: 5 } } }, false, now);
      const { id } = await listed(30);
      let answers: unknown[] = [];
      wait.mockImplementationOnce(async () => { answers = [await plan("larry")]; });
      expect(result(await press(id)).is).toBe("done");
      expect(answers).toEqual([{ ok: false, gone: false, message: "Another team is taking that issue right now. Try again in two minutes." }]);
      expect(await plan("ana")).toMatchObject({ is: "board" });
    });
    it("looks once when GitHub's answer gets lost, at each step", async () => {
      for (const step of [1, 2, 3]) {
        const number = 60 + step;
        await add(number, `Issue ${number}`, { labels: [FEATURE, THEIRS] });
        const { id } = await listed(number);
        let count = 0;
        hub.state.before = () => { count += 1; if (count !== step) return undefined; hub.state.before = null; return { lose: true }; };
        expect([step, result(await press(id)).is, labelsOf(number), onGitHub(number).assignees.length]).toEqual([step, "done", MOVED, 1]);
      }
    });
    it("is settled before the next list of either team when a press stopped halfway", async () => {
      const crash = async () => { throw new Error("The Worker stopped."); };
      for (const [number, who] of [[70, "larry"], [71, "ana"]] as const) {
        await add(number, `Issue ${number}`, { labels: [FEATURE, THEIRS] });
        const { id } = await listed(number);
        wait.mockImplementationOnce(crash);
        await expect(press(id)).rejects.toThrow("The Worker stopped.");
        expect([number, labelsOf(number)]).toEqual([number, BOTH]);
        // While it has both labels, neither team can take it or change it, and it says nothing yet.
        expect(await hers()).toHaveLength(number - 70);
        await look(5, who, LATER);
        expect([number, labelsOf(number)]).toEqual([number, MOVED]);
        expect((await hers()).map((one) => one.number)).toContain(number);
        await db.boardPublish.deleteMany({ where: { teamId: { in: [ids.owls!, ids.larks!] } } });
      }
    });
    it("goes back when this is switched off by then, for the next list of either team", async () => {
      for (const [number, who, flag] of [[72, "larry", "take_from_team"], [73, "ana", "pick_work"]] as const) {
        await add(number, `Issue ${number}`, { labels: [FEATURE, THEIRS] });
        const { id } = await listed(number);
        wait.mockImplementationOnce(async () => { throw new Error("The Worker stopped."); });
        await expect(press(id)).rejects.toThrow("The Worker stopped.");
        off.add(flag);
        await look(5, who, LATER);
        off.clear();
        expect([number, labelsOf(number)]).toEqual([number, HAD]);
        expect([await db.issueTake.count({ where: { repoId: repo.id } }), await hers()]).toEqual([0, []]);
        await db.boardPublish.deleteMany({ where: { teamId: { in: [ids.owls!, ids.larks!] } } });
      }
    });
    it("gives back both labels of a team that has two", async () => {
      const SECOND = "module: alarms";
      repo.labels.push(SECOND);
      await db.team.update({ where: { id: ids.larks! }, data: { repoLabels: [THEIRS, SECOND] } });
      await add(31, "Room alerts", { labels: [FEATURE, THEIRS, SECOND] });
      const { id } = await listed(31);
      // Before the first one comes off, and before the second.
      wait.mockImplementationOnce(async () => {});
      wait.mockImplementationOnce(async () => { expect(labelsOf(31)).toEqual([OWN, SECOND, FEATURE].sort()); off.add("take_from_team"); });
      expect(result(await press(id)).is).toBe("skipped");
      expect(labelsOf(31)).toEqual([FEATURE, THEIRS, SECOND].sort());
      off.clear();
      expect(result(await press((await listed(31)).id)).is).toBe("done");
      expect(labelsOf(31)).toEqual(MOVED);
    });
    it("leaves it to the one who settles it after a silence", async () => {
      const { id } = await listed(30);
      wait.mockImplementationOnce(async () => { await look(5, "larry", LATER); });
      expect(result(await press(id)).is).toBe("unknown");
      expect([labelsOf(30), (await hers()).length]).toEqual([MOVED, 1]);
    });
    it("goes back when it can't be taken anymore by then", async () => {
      const { id } = await listed(30);
      wait.mockImplementationOnce(async () => { throw new Error("The Worker stopped."); });
      await expect(press(id)).rejects.toThrow();
      await boardOf(2, { ...EMPTY, changes: { [keyOf(30)]: { size: "small" } } });
      await look(5, "larry", LATER);
      expect(labelsOf(30)).toEqual(HAD);
      expect([await db.issueTake.count({ where: { repoId: repo.id } }), await hers()]).toEqual([0, []]);
    });
    it(`lets go of ${FROM_ONE_TEAM_A_DAY} a day, whoever takes them`, async () => {
      for (let number = 80; number <= 80 + FROM_ONE_TEAM_A_DAY; number++) await add(number, `Issue ${number}`, { labels: [FEATURE, THEIRS] });
      for (let number = 80; number < 80 + FROM_ONE_TEAM_A_DAY; number++) expect(result(await press((await listed(number)).id)).is).toBe("done");
      expect(await why(80 + FROM_ONE_TEAM_A_DAY)).toBe(`${FROM_ONE_TEAM_A_DAY} issues left larks today, and that's the most for one day. Try again tomorrow, or ask them.`);
      expect(await listed(5)).toMatchObject({ is: "list" });
    });
    it("changes no week that's over, for either team", async () => {
      const weeks = async () => (await Promise.all(["owls", "larks"].map(async (name) => {
        const team = await db.team.findUniqueOrThrow({ where: { id: ids[name]! } });
        const work = (await loadRepoWork(db, [team], at("02-01"))).get(team.id)!;
        return [3, 4, 5].map((week) => isFinished(work.plans.get(week)));
      })));
      const before = await weeks();
      await press((await listed(30)).id);
      expect(await weeks()).toEqual(before);
    });
  });
});

describe("live coding", () => {
  const give = (number: number, week = 5) => step({ is: "move", card: keyOf(number), place: { member: INSTRUCTOR, week } });
  const lists = (when = now, teaches = [{ semesterId: `${slug}:spring`, track: "WEB_DEV" as const }]) => loadLiveLists(db, teaches, when);
  const mine = { id: "", repoUrl: "", repoLabels: [OWN] };
  const plan = async (week: number) => (await loadRepoWork(db, [{ ...mine, id: ids.owls!, repoUrl: `https://github.com/${repo.name}` }], new Date(0))).get(ids.owls!)!.plans.get(week)?.features.map(({ number }) => number) ?? [];
  const weeksLeft = async (number: number) => (await db.gitHubIssue.findFirstOrThrow({ where: { repoId: repo.id, number }, select: { leftWeeks: true } })).leftWeeks;

  it("gives an issue to the instructor of the class with one press, and only with a label", async () => {
    expect((await board()).canLive).toBe(true);
    expect(await plan(5)).toContain(2);
    await give(2);
    const seen = await made();
    expect(seen.rows.map(({ title }) => title)).toEqual(["The label “live coding”", "Place details"]);
    expect(seen.people).toEqual([]);
    // Nobody hears of it before someone publishes.
    expect((await lists())[0]!.issues).toEqual([]);
    expect(said((await press(seen.id)) as Published).map(([, is]) => is)).toEqual(["done", "done"]);
    expect(repo.issues[1]).toMatchObject({ labels: [FEATURE, OWN, LIVE], milestone: 5, assignees: [] });
    const page = await board();
    expect(page.cards.find(({ number }) => number === 2)).toMatchObject({ place: { member: INSTRUCTOR, week: 5 }, changes: [] });
    expect(page.points).toEqual({});
    // No plan of a week has it, so no badge does either.
    expect(await plan(5)).not.toContain(2);
    expect(await lists()).toEqual([{ id: expect.any(String), name: "Friday", semester: expect.any(String), issues: [{ number: 2, title: "Place details", url: `https://github.com/${repo.name}/issues/2`, team: "owls", due: at("03-13"), week: 5, is: "next" }] }]);
  });
  it("stays on the instructor's list after the class, until the team takes it back", async () => {
    await give(2);
    await go();
    const later = at("03-14");
    expect((await lists(later))[0]!.issues).toMatchObject([{ number: 2, is: "not done" }]);
    expect(repo.issues[1]).toMatchObject({ labels: [FEATURE, OWN, LIVE], milestone: 5 });
    await step({ is: "move", card: keyOf(2), place: "backlog" });
    const back = (await list("ana", later)) as PublishList;
    expect(back.rows.map(({ does }) => does)).toEqual([expect.arrayContaining(["Takes the label live coding off it"])]);
    expect(said((await press(back.id, "ana", later)) as Published)).toEqual([["Place details", "done"]]);
    expect(repo.issues[1]).toMatchObject({ labels: [FEATURE, OWN], milestone: null });
    expect((await lists(later))[0]!.issues).toEqual([]);
    // It was never the team's own work, so no week of theirs is missing something.
    expect(await weeksLeft(2)).toEqual([]);
  });
  it("still counts a feature of the team as left when it goes to the instructor after its week", async () => {
    await give(1);
    await go();
    expect(repo.issues[0]!.labels).toContain(LIVE);
    expect(await weeksLeft(1)).toEqual([4]);
  });
  it("has only the classes that this person teaches, and only teams that plan here in a public repo", async () => {
    await give(2);
    await go();
    expect(await lists(now, [])).toEqual([]);
    expect(await lists(now, [{ semesterId: `${slug}:fall`, track: "WEB_DEV" as const }])).toEqual([]);
    await db.team.update({ where: { id: ids.owls! }, data: { plansHere: false } });
    expect((await lists())[0]!.issues).toEqual([]);
    await db.team.update({ where: { id: ids.owls! }, data: { plansHere: true } });
    expect((await lists())[0]!.issues).toHaveLength(1);
    await db.gitHubRepo.update({ where: { id: repo.id }, data: { private: true } });
    expect((await lists())[0]!.issues).toEqual([]);
  });
  it("isn't there for a team with an EPL partner, also when the issue had the label before", async () => {
    await give(2);
    await go();
    await give(1);
    const waits = await made();
    await db.partnerCohort.create({ data: { userId: ids.pat!, cohortId } });
    await db.teamPartner.create({ data: { teamId: ids.owls!, userId: ids.pat!, cohortId } });
    const where = { teamId: ids.owls!, sprint: 2 };
    const gives: PickStep["step"] = { is: "move", card: keyOf(1), place: { member: INSTRUCTOR, week: 5 } };
    // Neither the board nor the list to pick from is there, so nothing offers it, and the server takes none.
    expect((await loadBrainstorm(db, ids.ana!, { team: null, sprint: 2 }, false, now)).page).toBeNull();
    expect(await loadPick(db, ids.ana!, where, now)).toBeNull();
    expect([await stepOnBoard(db, ids.ana!, { ...where, step: gives }, false, now), await stepOnPick(db, ids.ana!, { ...where, step: gives }, now)]).toEqual([null, null]);
    expect(await press(waits.id)).toBeNull();
    expect(repo.issues[0]!.labels).not.toContain(LIVE);
    expect((await lists())[0]!.issues).toEqual([]);
  });
  it("isn't there for a team without a class", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { sectionId: null } });
    await expect(give(2)).rejects.toThrow("Live coding isn't there for your team");
  });
  it("sends nothing when the team lost its class after someone looked at the list", async () => {
    await give(2);
    const { id } = await made();
    await db.team.update({ where: { id: ids.owls! }, data: { sectionId: null } });
    expect(await press(id)).toMatchObject({ ok: false });
    expect(repo.issues[1]!.labels).not.toContain(LIVE);
  });
});
