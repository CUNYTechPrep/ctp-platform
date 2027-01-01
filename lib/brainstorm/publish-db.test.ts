// Publish against the local Postgres (DATABASE_URL) and a made-up GitHub (scripts/github/practice-github.ts). Fixtures have a per-run suffix and are
// removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { getPublisher } from "../github/write";
import { loadRepoWork, isFinished } from "../team-badges/milestones";
import { practiceGitHub, type PracticeIssue, type PracticeRepo } from "../../scripts/github/practice-github";
import type { Step } from "./board";
import type { PublishList, Published } from "./outgoing";
import type { NewIssue } from "./new-issue";
import { CHANGES_A_DAY, GOOD_FOR, makeIssue, makePublish, runPublish } from "./publish";
import type { PickStep } from "./pick";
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
  it("leaves what's on the board in Brainstorm where it is", async () => {
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await newCard();
    await step({ is: "edit", card: keyOf(2), rev: await revOf(keyOf(2)), title: "Better title", text: "More words", size: "large" });
    expect(await page()).toMatchObject({ waits: 2, cards: expect.arrayContaining([expect.objectContaining({ number: 2, title: "Place details", size: "large" })]) });
    const { id, rows } = await listed();
    expect(JSON.stringify(rows)).not.toMatch(/Photos|Better title|More words/);
    await press(id);
    expect(repo.issues.map(({ title }) => title)).toEqual(["Old work", "Place details", "Theirs", "A pull request"]);
    expect(repo.issues[1]).toMatchObject({ body: "Words of Place details", labels: [FEATURE, OWN, "size: large"] });
    expect((await board()).cards.map(({ title }) => title)).toEqual(expect.arrayContaining(["Photos", "Better title"]));
    // Without Brainstorm they can't open that board, so nothing says that something waits there.
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: false } });
    expect((await page())!.waits).toBe(0);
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
