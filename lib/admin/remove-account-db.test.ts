import { inspect } from "node:util";
// Removing an account, against the local Postgres and a made-up router. Everything it
// makes has a per-run suffix and is removed at the end.

import { NO_EXTRAS } from "../invitations/extras";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import type { Role } from "../../generated/prisma-node/enums";
import { createRouterKey } from "../ai/create-router-key";
import { linkKey, listKeyHolders } from "../ai/router-keys";
import { loadHomeworkTokens, loadPlatformTokens } from "../ai/token-use";
import { screenMagicLinkEmail, screenSessionCreate, validateUserInfoHook, type HookDeps } from "../auth/hooks";
import { memoryAvatarStore, type AvatarStore } from "../avatars/store";
import { changeBadge, listBadgeHolders } from "../badges/service";
import { fellowPlace, loadHomeworkViewer, reviewSections, type HomeworkPlace } from "../homework/access";
import { answerExcuse, askToBeExcused } from "../homework/excuses";
import { loadHomeworkFeed } from "../homework/feed";
import { loadHelpers } from "../homework/fellow";
import { loadReviewedWork, loadSectionGrid } from "../homework/review";
import { saveSections, sectionsSchema } from "../homework/sections";
import { flagToShare, loadFlagged } from "../homework/share";
import { importPeople } from "../invitations/import";
import { createInvitation } from "../invitations/service";
import { findProfile, listDirectory } from "../profiles/service";
import { loadClosedAccount } from "./closed-account";
import { listPeople } from "./people";
import { removeAccount } from "./remove-account";
import { changeRoles } from "./roles";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { inSemester, twoSemesters, nowTeaches } from "../dev-data/test-cohort";

const ADMIN = { roles: ["STAFF" as const], ...EVERY_STAFF_ACCESS };
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = createNodeClient(url);
const db = prisma;
const RUN = randomUUID().slice(0, 8);
const COHORT = `remove-${RUN}`;
const mail = (name: string) => `${name}-${RUN}@ctp-test.example`;
const login = (name: string) => `${name}-${RUN}`;
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const NOW = new Date();
const LATER = new Date("2091-02-10T17:00:00Z");
const deps: HookDeps = { db, bootstrapStaffLogins: [], now: () => new Date() };

const ids: Record<string, string> = {};
let cohortId = "";
let logged: string[] = [];
/** What the made-up router was asked, and how it answers for one key. */
let asked: string[] = [];
const keyIn = (address: unknown) => /\/([^/]+)\/state$/.exec(String(address))![1]!;
const routerThat = (answer: (key: string) => Response | Promise<Response>) => vi.fn<typeof fetch>(async (address) => (asked.push(keyIn(address)), answer(keyIn(address))));
const isOff = (id: string) => Response.json({ id, state: "off" });
const works = () => routerThat(isOff);

const make = async (name: string, role: Role, more: { extraRoles?: Role[]; githubLogin?: null } = {}) =>
  (ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: mail(name), githubLogin: login(name), image: "https://pictures.example/1.png", role, ...(role === "STAFF" ? { staffAccess: { create: EVERY_STAFF_ACCESS } } : {}), emailVerified: true, profile: { create: { visibility: "PUBLIC" } }, ...more } })).id);
const giveKeys = async (name: string, ...keys: string[]) => {
  for (const key of keys) await db.routerKey.create({ data: { routerId: `${RUN}-${key}`, kind: "CODE", userId: ids[name]! } });
};
const remove = (name: string, { fetcher = works(), actor = "staff", pictures = memoryAvatarStore() as AvatarStore | null, using = router as typeof router | null } = {}) =>
  removeAccount(db, { router: using, backends: null, pictures, now: new Date() }, { actorId: ids[actor]!, userId: ids[name]! }, fetcher);
const statusOf = async (name: string) => (await db.user.findUniqueOrThrow({ where: { id: ids[name]! } })).status;
const viewer = async (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, NOW);

beforeAll(async () => {
  await make("staff", "STAFF");
  await make("other-staff", "STAFF");
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
});
beforeEach(() => {
  asked = [];
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toMatch(/made-up|@/);
});
afterAll(async () => {
  const people = (await db.user.findMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } }, select: { id: true } })).map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
  await db.invitation.deleteMany({ where: { invitedById: { in: people } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: people } } });
  await prisma.$disconnect();
});

describe("someone who owns a model backend", () => {
  it("isn't an owner anymore, and it's written down", async () => {
    await make("owner", "EPL_PARTNER", { githubLogin: null });
    await db.backendOwner.create({ data: { backend: `anthropic:r${RUN}`, userId: ids.owner! } });
    expect(await remove("owner")).toMatchObject({ ok: true });
    expect(await db.backendOwner.count({ where: { userId: ids.owner! } })).toBe(0);
    expect(await db.auditLog.findMany({ where: { targetId: ids.owner!, action: "router_backend.owner_removed" }, select: { actorId: true, metadata: true } })).toEqual([{ actorId: ids.staff, metadata: { backend: `anthropic:r${RUN}` } }]);
  });
});

describe("the router keys come first", () => {
  it("leaves the account open when the router fails halfway, says which are off, and goes on the next time", async () => {
    await make("half", "FELLOW");
    await giveKeys("half", "h1", "h2", "h3");
    const second = `${RUN}-h2`;
    const badAnswers = [() => new Response("{}", { status: 500 }), () => new Response("{}", { status: 403 }), () => new Response("{}", { status: 404 }), () => Response.json({ id: second, state: "active" }), () => Promise.reject(new Error("made-up"))];
    for (const bad of badAnswers) {
      asked = [];
      const result = await remove("half", { fetcher: routerThat((key) => (key === second ? bad() : isOff(key))) });
      expect(result).toMatchObject({ ok: false, status: 502 });
      const { message } = result as { message: string };
      expect(message).toContain("The account is still open.");
      expect(message).toContain(`Turned off already: key ${RUN}-h1.`);
      expect(message).toContain(second);
      expect(asked).toEqual([`${RUN}-h1`, second]);
    }
    expect(await statusOf("half")).toBe("ACTIVE");
    expect(await db.profile.count({ where: { userId: ids.half! } })).toBe(1);
    expect(await db.auditLog.count({ where: { targetId: ids.half!, action: "user.closed" } })).toBe(0);

    // 409 is the router's answer for a key that's off for good.
    expect(await remove("half", { fetcher: routerThat((key) => (key === `${RUN}-h1` ? new Response("{}", { status: 409 }) : isOff(key))) })).toEqual({ ok: true, pictureLeft: false });
    expect(await statusOf("half")).toBe("CLOSED");
    expect(await db.routerKey.count({ where: { userId: ids.half! } })).toBe(3);

    // Once more changes nothing, and asks the router nothing.
    asked = [];
    expect(await remove("half")).toEqual({ ok: true, pictureLeft: false });
    expect(asked).toEqual([]);
    expect(await db.auditLog.count({ where: { targetId: ids.half!, action: "user.closed" } })).toBe(1);
  });

  it("needs the router only for someone who has keys", async () => {
    await make("keys-no-router", "FELLOW");
    await giveKeys("keys-no-router", "n1");
    expect(await remove("keys-no-router", { using: null })).toMatchObject({ ok: false, status: 503, message: expect.stringContaining("still open. No key was turned off.") });
    expect(await statusOf("keys-no-router")).toBe("ACTIVE");
    await make("no-keys", "MENTOR");
    expect(await remove("no-keys", { using: null })).toEqual({ ok: true, pictureLeft: false });
  });

  it("doesn't close the account over a key that was linked meanwhile", async () => {
    await make("busy", "FELLOW");
    await giveKeys("busy", "b1");
    const linksOneMore = routerThat(async (key) => {
      await linkKey(db, { actorId: ids.staff!, routerId: `${RUN}-b2`, kind: "MODELS", userId: ids.busy! });
      return isOff(key);
    });
    expect(await remove("busy", { fetcher: linksOneMore })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(`Turned off already: key ${RUN}-b1.`) });
    expect(await statusOf("busy")).toBe("ACTIVE");
    expect(await remove("busy")).toMatchObject({ ok: true });
    expect(asked).toContain(`${RUN}-b2`);
  });

  it("gives nobody a key once the account is closed, and turns off one that was being made", async () => {
    await make("late", "FELLOW");
    expect((await listKeyHolders(db)).some(({ id }) => id === ids.late)).toBe(true);
    const made = `${RUN}-l1`;
    // The account closes while the router makes the key.
    const fetcher = vi.fn<typeof fetch>(async (address) => {
      if (String(address).endsWith("/state")) return asked.push(keyIn(address)), isOff(keyIn(address));
      await remove("late");
      return Response.json({ id: made, key: "sk-made-up-for-this-test", scopes: ["code"] }, { status: 201 });
    });
    const create = (stopper: typeof router | null) => createRouterKey(db, router, { actorId: ids.staff!, userId: ids.late!, models: ["code"], lastDay: null }, fetcher, stopper);
    expect(await create(router)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("turned off again") });
    expect(asked).toEqual([made]);
    expect(await linkKey(db, { actorId: ids.staff!, routerId: made, kind: "CODE", userId: ids.late! })).toMatchObject({ ok: false, status: 409 });
    expect(await create(router)).toMatchObject({ ok: false, status: 409 });
    expect((await listKeyHolders(db)).some(({ id }) => id === ids.late)).toBe(false);
  });
});

describe("who can remove whom", () => {
  it("is staff only, and nobody themselves", async () => {
    await make("a-ta", "MENTOR");
    await make("target", "ALUMNI");
    await make("was-staff", "STAFF");
    await db.user.update({ where: { id: ids["was-staff"]! }, data: { status: "SUSPENDED" } });
    for (const actor of ["a-ta", "was-staff"]) expect(await remove("target", { actor })).toMatchObject({ ok: false, status: 403 });
    expect(await remove("staff")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("your own account") });
    expect(await removeAccount(db, { router, backends: null, pictures: null, now: NOW }, { actorId: ids.staff!, userId: "nobody" })).toMatchObject({ ok: false, status: 404 });
    expect([await statusOf("target"), await statusOf("staff")]).toEqual(["ACTIVE", "ACTIVE"]);
  });

  it("always leaves someone on staff, also when two remove each other at once", async () => {
    await make("pair-a", "STAFF");
    await make("pair-b", "STAFF");
    const results = await Promise.all([remove("pair-b", { actor: "pair-a" }), remove("pair-a", { actor: "pair-b" })]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect([await statusOf("pair-a"), await statusOf("pair-b")].sort()).toEqual(["ACTIVE", "CLOSED"]);
  });
});

describe("a closed account", () => {
  const items: Record<string, { id: string; versionId: string }> = {};
  const work: Record<string, string> = {};
  const pictures = memoryAvatarStore();
  const AVATAR = "avatars/made-up.png";
  const totals = async () => ({ platform: await loadPlatformTokens(db, ADMIN, 7, LATER), homework: await loadHomeworkTokens(db, [{ semesterId: inSemester(cohortId).semesterId, track: "WEB_DEV" }]) });
  let before: Awaited<ReturnType<typeof totals>>;
  let publicId = "";
  let place: HomeworkPlace;
  const sectionsFile = () =>
    sectionsSchema.parse({
      cohort: COHORT,
      sections: [
        {
          name: "Friday",
          slug: "friday",
          classes: [{ week: 1, startsAt: "2027-01-29T20:00:00Z" }, { week: 2, startsAt: "2027-02-05T20:00:00Z" }],
          members: [{ github: login("ana"), role: "FELLOW" }, { github: login("ben"), role: "FELLOW" }, { github: login("ta"), role: "TA" }, { github: login("teacher"), role: "INSTRUCTOR" }],
        },
      ],
    });

  beforeAll(async () => {
    await make("ana", "FELLOW", { extraRoles: ["ALUMNI"] });
    for (const name of ["ben", "ta", "teacher", "mentor"]) await make(name, name === "ben" ? "FELLOW" : name === "teacher" ? "STAFF" : "MENTOR");
    await db.user.update({ where: { id: ids.ta! }, data: nowTeaches("TA") });
    await db.user.update({ where: { id: ids.teacher! }, data: nowTeaches("INSTRUCTOR") });
    const ana = ids.ana!;
    publicId = (await db.profile.update({ where: { userId: ana }, data: { avatarKey: AVATAR } })).publicId;
    await pictures.put(AVATAR, new Uint8Array([1]), "image/png");
    await saveSections(db, sectionsFile());
    const friday = await db.section.findFirstOrThrow({ where: { cohortId } });
    await db.cohortMembership.create({ data: { userId: ana, cohortId, role: "FELLOW" } });
    await db.badge.create({ data: { userId: ana, kind: "TPM", shown: true } });
    const team = await db.team.create({ data: { ...inSemester(cohortId), track: "WEB_DEV", name: `Owls ${RUN}` } });
    for (const [about, own] of [[ana, false], [ana, true], [ids.ben!, false]] as const) await db.standupNote.create({ data: { teamId: team.id, userId: about, week: 1, own, did: "The map", writtenById: ana, writtenAt: NOW } });
    await db.teamNote.create({ data: { teamId: team.id, week: 1, authorId: ana, followedUpById: ana, worry: 2, text: "Good start", writtenAt: NOW } });
    const by = (userId: string) => ({ plannedById: userId, plannedAt: NOW, retroById: userId, retroAt: NOW, closedById: userId, closedAt: NOW });
    await db.teamSprint.createMany({ data: [{ teamId: team.id, sprint: 1, goal: "The map works", ...by(ana) }, { teamId: team.id, sprint: 2, goal: "Search works", ...by(ids.ben!) }] });
    await giveKeys("ana", "a1");
    await db.authenticator.create({ data: { userId: ana, secret: "made-up", shownTo: "made-up", confirmedAt: new Date(), backupCodes: { create: { hash: "made-up" } } } });
    await db.session.create({ data: { userId: ana, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
    await db.account.create({ data: { userId: ana, providerId: "github", accountId: RUN, accessToken: "made-up" } });
    // Two addresses that only differ in a letter that LIKE reads as "any".
    for (const address of [mail("ana"), mail("ana").replace("-", "_")]) await db.verification.create({ data: { identifier: `magic-link:${randomUUID()}`, value: JSON.stringify({ email: address, type: "magic-link" }), expiresAt: new Date(Date.now() + 60_000) } });
    for (const target of [{ email: mail("ana") }, { githubLogin: login("ana") }, { email: mail("somebody-new") }]) await db.invitation.create({ data: { ...target, role: "MENTOR", invitedById: ids.staff!, expiresAt: new Date(Date.now() + 86_400_000) } });
    // One she sent herself.
    await db.invitation.create({ data: { email: mail("invited-by-ana"), role: "MENTOR", invitedById: ana, expiresAt: new Date(Date.now() + 86_400_000) } });

    for (const [slug, kind, sectionId] of [["code", "CODE", null], ["friday-only", "WRITING", friday.id], ["excused", "WRITING", null], ["entry-1", "ENTRY", null], ["entry-2", "ENTRY", null]] as const) {
      const position = Object.keys(items).length + 1;
      const item = await db.homeworkItem.create({ data: { ...inSemester(cohortId), sectionId, week: 1, position, slug, kind, sheetHeading: slug, versions: { create: { number: 1, title: slug, prompt: "Say it", contentHash: slug, publishedAt: new Date("2027-01-01") } } }, include: { versions: true } });
      items[slug] = { id: item.id, versionId: item.versions[0]!.id };
    }
    const turnIn = async (name: string, slug: string) => (await db.submission.create({ data: { userId: ids[name]!, itemId: items[slug]!.id, versionId: items[slug]!.versionId, status: "SUBMITTED", submittedAt: new Date("2027-02-01"), body: "What they wrote" } })).id;
    for (const slug of ["code", "friday-only", "entry-1"]) work[slug] = await turnIn("ana", slug);
    work.ben = await turnIn("ben", "code");
    for (const id of [work.code!, work["friday-only"]!, work.ben!]) await db.shareFlag.create({ data: { submissionId: id, note: "Say why.", flaggedById: ids.ta! } });
    await db.excuseRequest.create({ data: { userId: ana, itemId: items.excused!.id, reason: "A private reason", status: "ASKED", askedAt: NOW } });
    await db.excuseRequest.create({ data: { userId: ids.ben!, itemId: items.excused!.id, reason: "Another reason", status: "DECLINED", askedAt: NOW } });
    const { id: classSessionId } = await db.classSession.findFirstOrThrow({ where: { sectionId: friday.id, week: 1 } });
    for (const userId of [ana, ids.ben!]) {
      await db.attendanceMark.create({ data: { classSessionId, userId, state: "ABSENT", ask: "ASKED", askReason: "Another private reason", askedAt: NOW } });
      await db.attendanceException.create({ data: { sectionId: friday.id, userId, kind: "CAMERA", fromWeek: 1 } });
    }
    await db.hint.create({ data: { submissionId: work.code!, tier: 1, text: "", source: "HAIKU", workHash: "", tokensIn: 100, tokensOut: 10, createdAt: LATER } });
    await db.chatMessage.create({ data: { itemId: items.code!.id, userId: ana, position: 1, kind: "ANSWER", tokensIn: 40, tokensOut: 4, createdAt: LATER } });
    await db.drawingAsk.create({ data: { itemId: items.code!.id, userId: ana, tokensIn: 7, tokensOut: 3, createdAt: LATER } });
    await db.logRead.create({ data: { itemId: items["entry-1"]!.id, userId: ana, tokensIn: 5, tokensOut: 5, createdAt: LATER } });
    await db.evidenceFeedback.create({ data: { submissionId: work["entry-1"]!, part: "agents", accepted: false, notYet: true, note: "What did you ask?", words: "", claim: { text: "Earlier words", link: "" }, at: NOW } });
    before = await totals();
    place = fellowPlace(await viewer("ana"))!;

    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await remove("ana", { pictures, fetcher: works() })).toEqual({ ok: true, pictureLeft: false });
  });

  it("has lost its profile, picture, badges, places, sessions and sign-in links", async () => {
    const userId = ids.ana!;
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ name: `ana ${RUN}`, status: "CLOSED", image: null });
    const left = await Promise.all([db.profile, db.badge, db.session, db.authenticator, db.backupCode, db.cohortMembership, db.sectionMember, db.organizationMembership].map((table) => (table as typeof db.session).count({ where: { userId } })));
    expect(left).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(pictures.keys()).toEqual([]);
    expect(await db.account.findMany({ where: { userId }, select: { accessToken: true } })).toEqual([{ accessToken: null }]);
    const links = await db.verification.findMany({ where: { value: { contains: RUN } } });
    expect(links.map(({ value }) => (JSON.parse(value) as { email: string }).email)).toEqual([mail("ana").replace("-", "_")]);
    await db.verification.deleteMany({ where: { id: { in: links.map(({ id }) => id) } } });
  });

  it("isn't named under the notes they took on a team", async () => {
    expect(await db.teamNote.findMany({ where: { team: { cohortId } }, select: { text: true, authorId: true, followedUpById: true } })).toEqual([{ text: "Good start", authorId: null, followedUpById: null }]);
  });
  it("has no standup notes, and isn't named under the ones they wrote for a teammate", async () => {
    expect(await db.standupNote.findMany({ where: { team: { cohortId } }, select: { userId: true, did: true, writtenById: true } })).toEqual([{ userId: ids.ben, did: "The map", writtenById: null }]);
  });

  it("isn't named on its team's sprints, and what the team wrote stays", async () => {
    const sprints = await db.teamSprint.findMany({ where: { team: { cohortId } }, orderBy: { sprint: "asc" }, select: { goal: true, plannedById: true, plannedAt: true, retroById: true, closedById: true, closedAt: true } });
    expect(sprints).toEqual([
      { goal: "The map works", plannedById: null, plannedAt: NOW, retroById: null, closedById: null, closedAt: NOW },
      { goal: "Search works", plannedById: ids.ben, plannedAt: NOW, retroById: ids.ben, closedById: ids.ben, closedAt: NOW },
    ]);
  });

  it("has no attendance and no reason on an excuse, and a classmate keeps both", async () => {
    const where = { userId: { in: [ids.ana!, ids.ben!] } };
    expect(await db.attendanceMark.findMany({ where, select: { userId: true } })).toEqual([{ userId: ids.ben }]);
    // With the words they had changed since. The entry itself stays.
    expect(await db.evidenceFeedback.count({ where: { submissionId: work["entry-1"]! } })).toBe(0);
    expect(await db.attendanceException.findMany({ where, select: { userId: true } })).toEqual([{ userId: ids.ben }]);
    const excuses = await db.excuseRequest.findMany({ where, select: { userId: true, reason: true, status: true } });
    expect(excuses).toHaveLength(2);
    expect(excuses).toEqual(expect.arrayContaining([{ userId: ids.ana, reason: "", status: "ASKED" }, { userId: ids.ben, reason: "Another reason", status: "DECLINED" }]));
    // A request that was on its way when the account was closed.
    expect(await askToBeExcused(db, { place, userId: ids.ana!, itemId: items.excused!.id }, "One more reason", NOW)).toBe("missing");
    expect(await db.excuseRequest.count({ where: { userId: ids.ana!, reason: { not: "" } } })).toBe(0);
  });

  it("ends the invitations for them and the ones they sent, and no others", async () => {
    const all = await db.invitation.findMany({ where: { OR: [{ email: { contains: RUN } }, { githubLogin: { contains: RUN } }] } });
    expect(all.filter(({ revokedAt }) => revokedAt).map(({ email, githubLogin }) => email ?? githubLogin).sort()).toEqual([login("ana"), mail("ana"), mail("invited-by-ana")].sort());
    expect(all.filter(({ revokedAt }) => !revokedAt)).toHaveLength(1);
  });

  it("is in the audit log without a name or an address", async () => {
    const entry = await db.auditLog.findFirstOrThrow({ where: { action: "user.closed", targetId: ids.ana! } });
    expect(entry).toMatchObject({ actorId: ids.staff, metadata: { keys: 1, cohorts: [cohortId], sections: [expect.any(String)], organizations: [] } });
    // The test's cohort has an id with this in it.
    expect(JSON.stringify({ ...(entry.metadata as object), cohorts: [] })).not.toContain(RUN);
  });

  it("can't sign in by GitHub, by email link, or with an invitation", async () => {
    const oauth = (action: string, name: string) => ({ action, method: "oauth", oauth: { providerId: "github", profile: { login: name } } });
    const closed = { error: "account_closed" };
    const user = { email: mail("ana"), emailVerified: true };
    // An invitation from before, which nobody revoked.
    const old = await db.invitation.create({ data: { email: mail("ana"), githubLogin: login("ana"), role: "MENTOR", invitedById: ids.staff!, expiresAt: new Date(Date.now() + 86_400_000) } });
    expect(await validateUserInfoHook(deps, { user: { ...user, id: ids.ana }, source: oauth("sign-in", login("ana")) })).toMatchObject(closed);
    expect(await validateUserInfoHook(deps, { user, source: oauth("link-account", "another-login") })).toMatchObject(closed);
    // The same GitHub account with a new address.
    expect(await validateUserInfoHook(deps, { user: { email: mail("ana-moved"), emailVerified: true }, source: oauth("create-user", login("ana").toUpperCase()) })).toMatchObject(closed);
    expect(await validateUserInfoHook(deps, { user, source: oauth("create-user", login("ana")) })).toMatchObject(closed);
    expect(await screenMagicLinkEmail({ ...deps, bootstrapStaffLogins: [login("ana")] }, mail("ana"), old.id)).toMatchObject({ code: "account_closed" });
    for (const method of ["github", "magic-link"] as const) expect(await screenSessionCreate({ ...deps, bootstrapStaffLogins: [login("ana")] }, { userId: ids.ana!, method, invitationId: old.id })).toMatchObject({ code: "account_closed" });
    await db.invitation.delete({ where: { id: old.id } });
  });

  it("isn't invited again, and gets no role, badge or section", async () => {
    const values = { role: "MENTOR" as const, cohortId: "", organizationId: "", expiresInDays: 14, ...NO_EXTRAS };
    for (const target of [{ email: mail("ana"), githubLogin: "" }, { email: "", githubLogin: login("ana") }, { email: mail("ben"), githubLogin: login("ana") }]) {
      const result = await createInvitation(db, { actorId: ids.staff!, values: { ...values, ...target }, now: NOW, findGitHub: async (name) => ({ ok: true, account: { id: `made-up-${name}`, login: name, name: null } }) });
      expect(result).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("account was removed") });
      expect(result).not.toHaveProperty("account");
    }
    const upload = (seen: string | null) => importPeople(db, { actorId: ids.staff!, now: NOW, values: { emails: [mail("ana")], ...values, cohortId, seen } });
    const looked = await upload(null);
    expect(looked).toMatchObject({ ok: true, rows: [{ will: "nothing", why: "closed" }] });
    expect(await upload((looked as { seen: string }).seen)).toMatchObject({ ok: true, saved: true });
    expect(await changeRoles(db, { actorId: ids.staff!, userId: ids.ana!, from: ["FELLOW", "ALUMNI"], to: ["STAFF"], source: "admin" })).toMatchObject({ ok: false, status: 409 });
    expect(await changeBadge(db, { actorId: ids.staff!, userId: ids.ana!, change: { kind: "TPM", give: true } })).toMatchObject({ ok: false, status: 409 });
    expect(await saveSections(db, sectionsFile())).toEqual({ ok: true, leftOut: [login("ana")], dropped: [], lookedUp: [], withoutRole: [] });
    expect(await db.sectionMember.count({ where: { githubLogin: login("ana") } })).toBe(0);
    expect(await db.cohortMembership.count({ where: { userId: ids.ana! } })).toBe(0);
  });

  it("is in no list or picker, and has no profile page", async () => {
    expect(await findProfile(db, publicId)).toBeNull();
    expect((await listDirectory(db, { userId: ids.staff!, roles: ["STAFF"], dropped: false }, { q: `ana ${RUN}` })).rows).toEqual([]);
    expect((await listBadgeHolders(db, { filters: { q: `ana ${RUN}` }, manager: { ...ADMIN, teaches: [] } })).rows).toEqual([]);
    expect(JSON.stringify(await loadHelpers(db, inSemester(cohortId), ids.ben!))).not.toContain(`ana ${RUN}`);
    expect((await listPeople(db, { q: `ana ${RUN}` })).rows).toEqual([]);
    expect((await listPeople(db, { q: `ana ${RUN}`, closed: true })).rows).toMatchObject([{ id: ids.ana, status: "CLOSED" }]);
  });

  it("shows its work to staff and to nobody else", async () => {
    const reads = async (name: string, id = work.code!) => (await loadReviewedWork(db, await viewer(name), id, NOW)) !== null;
    for (const slug of ["code", "friday-only", "entry-1"]) {
      expect(await Promise.all(["ta", "ben", "mentor", "ana"].map((name) => reads(name, work[slug])))).toEqual([false, false, false, false]);
      expect(await reads("staff", work[slug])).toBe(true);
    }
    expect(await loadReviewedWork(db, await viewer("staff"), work.code!, NOW)).toMatchObject({ closedId: ids.ana, fellow: `ana ${RUN}`, body: "What they wrote", share: null, hints: [{ tier: 1 }] });
    // A TA never sees which hints a fellow asked for.
    await db.hint.create({ data: { submissionId: work.ben!, tier: 1, text: "", source: "WRITTEN", workHash: "" } });
    expect(await loadReviewedWork(db, await viewer("ta"), work.ben!, NOW)).toMatchObject({ hints: [] });
    // Staff who aren't in a section still can't read the work of an open account, and the TA still can.
    expect([await reads("staff", work.ben), await reads("ta", work.ben)]).toEqual([false, true]);
  });

  it("is gone from the section's pages, for its TA and its instructor", async () => {
    for (const name of ["ta", "teacher"]) {
      const who = await viewer(name);
      const [section] = await reviewSections(db, who);
      const grid = await loadSectionGrid(db, section!, null, NOW);
      expect(grid.rows.map((row) => row.name)).toEqual([`ben ${RUN}`]);
      expect(grid.excuses.map(({ reason }) => reason)).toEqual(["Another reason"]);
      expect((await loadFlagged(db, section!, null)).map(({ submissionId }) => submissionId)).toEqual([work.ben]);
      expect(await flagToShare(db, who, work.code!, "Again")).toBe("missing");
      const excuse = await db.excuseRequest.findFirstOrThrow({ where: { userId: ids.ana! } });
      expect(await answerExcuse(db, who, excuse.id, { approve: true, askedAt: excuse.askedAt }, NOW)).toBe("missing");
      expect(await loadHomeworkFeed(db, who, ids.ana!, NOW)).toBeNull();
    }
  });

  it("changes none of the numbers", async () => {
    expect(before.platform.all).toMatchObject({ tokensIn: 152, tokensOut: 22, requests: 4, people: 1 });
    expect(await totals()).toEqual(before);
  });

  it("has everything that's kept on one page for staff, without the reason for an excuse", async () => {
    const kept = await loadClosedAccount(db, ids.ana!);
    expect(kept).toMatchObject({ name: `ana ${RUN}`, closed: { by: `staff ${RUN}` }, places: [COHORT, "Friday"], keys: [{ routerId: `${RUN}-a1`, kind: "CODE" }] });
    expect(kept!.work.map(({ title, progress, submissionId }) => [title, progress, submissionId])).toEqual([["code", "turned-in", work.code], ["friday-only", "turned-in", work["friday-only"]], ["excused", "excuse-asked", null], ["entry-1", "turned-in", work["entry-1"]]]);
    expect(kept!.tokens.map(({ title, used }) => [title, used.tokensIn + used.tokensOut])).toEqual([["code", 164], ["entry-1", 10]]);
    expect(JSON.stringify(kept)).not.toContain("private reason");
    expect(await loadClosedAccount(db, ids.ben!)).toBeNull();
  });

  it("says so when the picture's file couldn't be deleted", async () => {
    for (const [name, store] of [["no-store", null], ["bad-store", { ...memoryAvatarStore(), delete: () => Promise.reject(new Error("made-up")) }]] as const) {
      await make(name, "MENTOR");
      await db.profile.update({ where: { userId: ids[name]! }, data: { avatarKey: `avatars/${name}.png` } });
      expect(await remove(name, { pictures: store })).toEqual({ ok: true, pictureLeft: true });
      expect(await statusOf(name)).toBe("CLOSED");
    }
  });
});
