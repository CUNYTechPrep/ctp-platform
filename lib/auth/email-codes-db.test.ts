// The code after an email link, through Better Auth's own routes and the local Postgres. An email link alone must open nothing.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EVERY_STAFF_ACCESS } from "../permissions";
import { Role } from "../../generated/prisma-node/enums";
import { createNodeClient } from "../db-node";
import type { MailMessage } from "../email";
import { codeStep, CODE_MINUTES, connectApp, enterCode, resetAuthenticator, seal, TRIES, unseal } from "./authenticator";
import type { AuthConfig } from "./config";
import { createAuth } from "./create-auth";
import { screenMagicLinkRequest, screenSessionCreate, validateUserInfoHook } from "./hooks";
import { fallbackRateStore } from "./rate-limit";
import { loadSession, loadWaiting, signInEnded } from "./session";
import { readSignInLink, verifyRequest } from "./sign-in-link";
import { codeAt, stepAt } from "./totp";
import { createSignInPath } from "./verification";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), forbidden: vi.fn() }));

const BASE = "http://localhost:8787";
const RUN = randomUUID().slice(0, 8);
const db = createNodeClient(process.env.DATABASE_URL!);
const SECRET = "test-secret-for-email-codes-0123456789-0123456789";
const config: AuthConfig = { secret: SECRET, baseURL: BASE, github: null, bootstrapStaffLogins: [], mailer: { kind: "none" }, devOutbox: false };
const sent: MailMessage[] = [];
const auth = createAuth({ db, config, kv: { get: async () => null, put: async () => {} }, mailer: { send: async (message) => void sent.push(message) }, hasStaff: async () => true });
const email = (name: string) => `${name}-${RUN}@codes.example`;
let [staff, pat, count] = ["", "", 0];

const person = async (name: string, role: Role, extra = {}) => (await db.user.create({ data: { name, email: email(name), emailVerified: true, role, ...extra } })).id;
const call = (path: string, cookie: string, init: RequestInit = {}) => auth.handler(new Request(`${BASE}/api/auth${path}`, { ...init, headers: { origin: BASE, cookie, "content-type": "application/json" } }));
const cookieOf = (response: Response) => response.headers.getSetCookie().map((each) => each.split(";")[0]).find((each) => each?.includes("session_token=") && !each.endsWith("=")) ?? "";
const headersOf = (cookie: string) => new Headers({ cookie });
const waitingOf = async (cookie: string, now?: Date) => (await loadWaiting(db, SECRET, headersOf(cookie), now))!;

const pathOf = (response: Response) => response.headers.get("location")?.replace(BASE, "");

/** Asks for a link, opens it and presses the button. */
async function byLink(address: string) {
  await call("/sign-in/magic-link", "", { method: "POST", body: JSON.stringify({ email: address, callbackURL: "/directory" }) });
  const link = new URL(/https?:\/\/\S+/.exec(sent.filter(({ to }) => to === address).at(-1)!.text)![0]);
  const response = await auth.handler(verifyRequest(new Request(`${BASE}/api/sign-in-link`, { method: "POST", headers: { origin: BASE } }), readSignInLink((name) => link.searchParams.get(name))!));
  return { cookie: cookieOf(response), goesTo: pathOf(response) };
}
/** The secret behind the QR code, as the app would have it. */
const secretOf = async (userId: string) => unseal((await db.authenticator.findUniqueOrThrow({ where: { userId } })).secret, userId, SECRET);
const code = async (userId: string, now: Date, steps = 0) => codeAt(await secretOf(userId), stepAt(now) + steps);
/** Somewhere no code was used yet, so tests don't wait for each other's 30 seconds. */
const later = () => new Date(Date.now() + 60_000 * ++count);

/** A partner with an app, and the backup codes they got. */
async function connected(name: string) {
  const userId = await person(name, Role.EPL_PARTNER);
  const waiting = await waitingOf((await byLink(email(name))).cookie);
  await codeStep(db, SECRET, waiting);
  const now = new Date();
  const result = await enterCode(db, SECRET, waiting, await code(userId, now), now);
  if (!result.ok) throw new Error(result.message);
  return { userId, backupCodes: result.backupCodes! };
}

/** Everything that a session could open, for someone who only used a link. */
async function opensNothing(cookie: string) {
  expect(cookie).toContain("session_token=");
  expect(await loadSession(auth, db, headersOf(cookie))).toBeNull();
  expect(await (await call("/get-session", cookie)).json()).toBeNull();
  for (const path of ["/list-sessions", "/list-accounts"]) expect((await call(path, cookie)).status, path).toBe(403);
  for (const path of ["/link-social", "/change-email", "/delete-user", "/revoke-other-sessions", "/update-session"]) expect((await call(path, cookie, { method: "POST", body: "{}" })).ok, path).toBe(false);
}

beforeAll(async () => {
  staff = await person("staff", Role.STAFF, { staffAccess: { create: EVERY_STAFF_ACCESS } });
  pat = await person("pat", Role.EPL_PARTNER);
});
beforeEach(async () => {
  await db.session.deleteMany({ where: { userId: pat } });
  await db.authenticator.deleteMany({ where: { userId: pat } });
});
afterAll(async () => {
  const ids = (await db.user.findMany({ where: { email: { endsWith: `-${RUN}@codes.example` } }, select: { id: true } })).map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } });
  await db.event.deleteMany({ where: { actorId: { in: ids } } });
  await db.invitation.deleteMany({ where: { invitedById: staff } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("a link alone", () => {
  it("opens nothing, from the sign-in page", async () => {
    const { cookie, goesTo } = await byLink(email("pat"));
    expect(goesTo).toBe("/sign-in/code?next=%2Fdirectory");
    await opensNothing(cookie);
    expect(await waitingOf(cookie)).toMatchObject({ userId: pat, email: email("pat") });
    expect(await db.event.count({ where: { actorId: pat, name: "core.user.signed_in" } })).toBe(0);
  });

  it("opens nothing, from an invitation", async () => {
    const invitation = await db.invitation.create({ data: { email: email("invited"), role: Role.EPL_PARTNER, invitedById: staff, expiresAt: new Date(Date.now() + 86_400_000) } });
    const path = await createSignInPath((await auth.$context).internalAdapter, { id: invitation.id, email: email("invited") }, new Date());
    const response = await auth.handler(new Request(BASE + path, { headers: { origin: BASE } }));
    expect(pathOf(response)).toBe("/sign-in/code?next=%2Fme");
    await opensNothing(cookieOf(response));
    expect(await waitingOf(cookieOf(response))).toMatchObject({ email: email("invited") });
  });

  it("has a quarter of an hour, and looking at the page doesn't make it longer", async () => {
    const { cookie } = await byLink(email("pat"));
    const ends = async () => (await db.session.findFirstOrThrow({ where: { userId: pat } })).expiresAt.getTime();
    const first = await ends();
    expect(first - Date.now()).toBeLessThanOrEqual(CODE_MINUTES * 60_000);
    await call("/get-session", cookie);
    await loadSession(auth, db, headersOf(cookie));
    expect(await ends()).toBe(first);
    expect(await waitingOf(cookie, new Date(first))).toBeNull();
    const waiting = await waitingOf(cookie);
    await codeStep(db, SECRET, waiting);
    const now = new Date(first + 1000);
    expect(await enterCode(db, SECRET, waiting, await code(pat, now), now)).toMatchObject({ ok: false, status: 409 });
    expect(await loadSession(auth, db, headersOf(cookie))).toBeNull();
  });

  it("says that the time was over only to whoever had the sign-in", async () => {
    const { cookie } = await byLink(email("pat"));
    const ended = (of: string, now?: Date) => signInEnded(db, SECRET, headersOf(of), now);
    const { endsAt } = await waitingOf(cookie);
    expect(await ended(cookie)).toBe(false);
    expect(await ended(cookie, endsAt)).toBe(true);
    // Better Auth deletes one that's over as soon as something asks for it.
    await db.session.deleteMany({ where: { userId: pat } });
    expect(await ended(cookie)).toBe(true);
    expect(await ended(cookie.slice(0, -12) + "AAAAAAAAAAAA")).toBe(false);
    expect(await ended("")).toBe(false);
  });

  it("can still sign out", async () => {
    const { cookie } = await byLink(email("pat"));
    expect((await call("/sign-out", cookie, { method: "POST", body: "{}" })).status).toBe(200);
    expect(await waitingOf(cookie)).toBeNull();
  });

  it("isn't taken for someone else with a cookie that we didn't sign", async () => {
    const { cookie } = await byLink(email("pat"));
    expect(await waitingOf(cookie.slice(0, -12) + "AAAAAAAAAAAA")).toBeNull();
    expect(await waitingOf("better-auth.session_token=%E0%A4%A")).toBeNull();
  });
});

describe("the first time", () => {
  it("connects an app, gives backup codes once, and opens the session", async () => {
    const { cookie } = await byLink(email("pat"));
    const waiting = await waitingOf(cookie);
    const step = await codeStep(db, SECRET, waiting);
    expect(step).toMatchObject({ kind: "connect", startedBefore: false });
    // The same one when they reload the page.
    expect(await codeStep(db, SECRET, waiting)).toEqual(step);
    expect(await enterCode(db, SECRET, waiting, "000000x", new Date())).toMatchObject({ ok: false, status: 422 });
    await opensNothing(cookie);

    const now = new Date();
    const result = await enterCode(db, SECRET, waiting, await code(pat, now), now);
    expect(result).toMatchObject({ ok: true });
    const codes = (result as { backupCodes: string[] }).backupCodes;
    expect(new Set(codes).size).toBe(10);
    for (const each of codes) expect(each).toMatch(/^[a-z2-9]{5}-[a-z2-9]{5}$/);
    expect((await loadSession(auth, db, headersOf(cookie)))?.user.id).toBe(pat);
    expect(await waitingOf(cookie)).toBeNull();
    expect(await db.event.count({ where: { actorId: pat, name: "core.user.signed_in" } })).toBe(1);
    // Neither the secret nor a backup code is anywhere as it is.
    const stored = JSON.stringify([await db.authenticator.findUnique({ where: { userId: pat }, include: { backupCodes: true } }), await db.auditLog.findMany({ where: { targetId: pat } })]);
    for (const each of [...codes, (step as { key: string }).key]) expect(stored).not.toContain(each);
  });

  it("gives a new secret to another session, so one that someone else saw never counts", async () => {
    const first = await waitingOf((await byLink(email("pat"))).cookie);
    await codeStep(db, SECRET, first);
    const now = new Date();
    const old = await code(pat, now);
    const second = await waitingOf((await byLink(email("pat"))).cookie);
    expect(await codeStep(db, SECRET, second)).toMatchObject({ kind: "connect", startedBefore: true });
    expect(await enterCode(db, SECRET, first, old, now)).toMatchObject({ ok: false, status: 409 });
    expect(await enterCode(db, SECRET, first, await code(pat, now), now)).toMatchObject({ ok: false, status: 409 });
    expect(await enterCode(db, SECRET, second, await code(pat, now), now)).toMatchObject({ ok: true });
    expect(await codeStep(db, SECRET, first)).toEqual({ kind: "code" });
  });

  it("still says after a reload that there was an earlier start", async () => {
    await codeStep(db, SECRET, await waitingOf((await byLink(email("pat"))).cookie));
    await db.authenticator.update({ where: { userId: pat }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
    const waiting = await waitingOf((await byLink(email("pat"))).cookie);
    const step = await codeStep(db, SECRET, waiting);
    expect(step).toMatchObject({ kind: "connect", startedBefore: true });
    expect(await codeStep(db, SECRET, waiting)).toEqual(step);
  });
});

describe("after that", () => {
  it("takes a code once, also when two come at once", async () => {
    const { userId } = await connected("twice");
    const [one, two] = [await waitingOf((await byLink(email("twice"))).cookie), await waitingOf((await byLink(email("twice"))).cookie)];
    const now = later();
    const same = await code(userId, now);
    const results = await Promise.all([one, two].map((each) => enterCode(db, SECRET, each, same, now)));
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await db.session.count({ where: { userId, needsCode: true } })).toBe(1);
  });

  it("takes each backup code once, however it's typed", async () => {
    const { userId, backupCodes } = await connected("backup");
    const now = later();
    const typed = ` ${backupCodes[0]!.toUpperCase().replace("-", " ")} `;
    expect(await enterCode(db, SECRET, await waitingOf((await byLink(email("backup"))).cookie), typed, now)).toEqual({ ok: true, left: 9 });
    const again = await waitingOf((await byLink(email("backup"))).cookie);
    expect(await enterCode(db, SECRET, again, backupCodes[0]!, now)).toMatchObject({ ok: false, status: 422 });
    // Someone else's is nothing here.
    const other = await connected("other");
    expect(await enterCode(db, SECRET, again, other.backupCodes[1]!, now)).toMatchObject({ ok: false, status: 422 });
    expect(await db.session.count({ where: { userId, needsCode: true } })).toBe(1);
  });

  it("waits after wrong codes, longer each time, with a right code too", async () => {
    const { userId } = await connected("wrong");
    const waiting = await waitingOf((await byLink(email("wrong"))).cookie);
    const now = later();
    // Never the right one: it's from an hour ago.
    const wrong = await code(userId, now, -120);
    const tries = await Promise.all(Array.from({ length: TRIES + 3 }, () => enterCode(db, SECRET, waiting, wrong, now)));
    expect(tries.map((each) => (each.ok ? 200 : each.status)).sort()).toEqual([422, 422, 422, 422, 429, 429, 429, 429]);
    expect(await db.authenticator.findUnique({ where: { userId } })).toMatchObject({ misses: TRIES, waitUntil: new Date(now.getTime() + 15 * 60_000) });
    expect(await enterCode(db, SECRET, waiting, await code(userId, now), now)).toMatchObject({ ok: false, status: 429, message: expect.stringContaining("Wait 15 minutes, then ask for a new sign-in link.") });
    expect(await codeStep(db, SECRET, waiting, now)).toEqual({ kind: "code", locked: expect.stringContaining("ask for a new sign-in link") });
    // Near its end, the wait is over before this sign-in is.
    expect(await codeStep(db, SECRET, { ...waiting, endsAt: new Date(now.getTime() + 20 * 60_000) }, new Date(now.getTime() + 13 * 60_000))).toEqual({ kind: "code", locked: expect.stringContaining("Wait 2 minutes, then reload this page and try again.") });

    await db.session.update({ where: { id: waiting.sessionId }, data: { expiresAt: new Date(now.getTime() + 86_400_000) } });
    const after = new Date(now.getTime() + 16 * 60_000);
    for (let at = 0; at < TRIES; at += 1) await enterCode(db, SECRET, waiting, wrong, after);
    expect(await db.authenticator.findUnique({ where: { userId } })).toMatchObject({ misses: 2 * TRIES, waitUntil: new Date(after.getTime() + 30 * 60_000) });
    const free = new Date(after.getTime() + 31 * 60_000);
    expect(await enterCode(db, SECRET, waiting, await code(userId, free), free)).toEqual({ ok: true });
    expect(await db.authenticator.findUnique({ where: { userId } })).toMatchObject({ misses: 0, waitUntil: null });
  });

  it("says which kind of code was wrong, and counts none that's too short", async () => {
    const { userId, backupCodes } = await connected("kinds");
    const waiting = await waitingOf((await byLink(email("kinds"))).cookie);
    const now = later();
    const says = async (typed: string) => {
      const result = await enterCode(db, SECRET, waiting, typed, now);
      return result.ok ? null : `${result.status} ${result.message}`;
    };
    const misses = async () => (await db.authenticator.findUniqueOrThrow({ where: { userId } })).misses;
    for (let at = 0; at <= TRIES; at += 1) expect(await says("12 34 5")).toBe("422 Type all 6 digits from your app.");
    expect(await misses()).toBe(0);
    expect(await says(await code(userId, now, -120))).toMatch(/^422 That code isn't right.*Set the time on your phone to automatic\.$/);
    const nearly = `${backupCodes[0]!.slice(0, -1)}${backupCodes[0]!.endsWith("a") ? "b" : "a"}`;
    const wrong = await says(nearly);
    expect(wrong).toMatch(/^422 That backup code isn't right/);
    // The same for one that's far off, and one that was used.
    expect(await says("x")).toBe(wrong);
    expect(await misses()).toBe(3);
  });

  it("opens nothing for someone who was suspended, or can only use GitHub now", async () => {
    const { userId } = await connected("changed");
    const { cookie } = await byLink(email("changed"));
    const waiting = await waitingOf(cookie);
    await db.user.update({ where: { id: userId }, data: { role: Role.FELLOW } });
    expect(await waitingOf(cookie)).toBeNull();
    await db.user.update({ where: { id: userId }, data: { role: Role.EPL_PARTNER, status: "SUSPENDED" } });
    expect(await waitingOf(cookie)).toBeNull();
    const now = later();
    expect(await enterCode(db, SECRET, waiting, await code(userId, now), now)).toMatchObject({ ok: false, status: 409 });
  });
});

describe("someone who uses GitHub too", () => {
  const deps = { db, bootstrapStaffLogins: [], now: () => new Date(), hasStaff: async () => true };
  const github = (userId: string) => db.account.create({ data: { userId, providerId: "github", accountId: randomUUID() } });
  const signedIn = async (userId: string) => (await db.session.create({ data: { token: randomUUID(), userId, needsCode: false, expiresAt: new Date(Date.now() + 86_400_000) } })).id;
  const linking = (address: string, action: string) => validateUserInfoHook(deps, { user: { email: address, emailVerified: true }, source: { action, method: "oauth", oauth: { providerId: "github", profile: { login: "someone-new", id: 987_654 } } } });

  it.each([Role.MENTOR, Role.TA])("gets nowhere with a link until they set up the app with GitHub (%s)", async (role) => {
    const name = `both-${role.toLowerCase()}`;
    const userId = await person(name, role);
    await github(userId);
    // Asking says nothing, so nobody can find out who has an account.
    expect(await screenMagicLinkRequest(deps, fallbackRateStore(), { email: email(name), clientIp: null })).toBeNull();
    const refused = await byLink(email(name));
    expect(refused).toEqual({ cookie: "", goesTo: "/sign-in?error=app_needed_first" });
    expect(await screenSessionCreate(deps, { userId, method: "magic-link" })).toMatchObject({ code: "app_needed_first" });
    expect(await screenSessionCreate(deps, { userId, method: "github" })).toBeNull();
    expect(await db.session.count({ where: { userId } })).toBe(0);

    const sessionId = await signedIn(userId);
    const me = { sessionId, userId, email: email(name) };
    expect(await codeStep(db, SECRET, me)).toMatchObject({ kind: "connect" });
    // One that was only shown doesn't count.
    expect((await byLink(email(name))).goesTo).toBe("/sign-in?error=app_needed_first");
    const now = new Date();
    expect(await connectApp(db, SECRET, me, "000000x", now)).toMatchObject({ ok: false, status: 422 });
    const result = await connectApp(db, SECRET, me, await code(userId, now), now);
    expect(result).toMatchObject({ ok: true });
    expect((result as { backupCodes: string[] }).backupCodes).toHaveLength(10);
    expect(await connectApp(db, SECRET, me, await code(userId, now, 1), now)).toMatchObject({ ok: false, status: 409 });

    const { cookie, goesTo } = await byLink(email(name));
    expect(goesTo).toBe("/sign-in/code?next=%2Fdirectory");
    await opensNothing(cookie);
    const waiting = await waitingOf(cookie);
    expect(await codeStep(db, SECRET, waiting)).toEqual({ kind: "code" });
    const next = later();
    expect(await enterCode(db, SECRET, waiting, await code(userId, next), next)).toEqual({ ok: true });
  });

  it("can't connect an app from a link that was open when GitHub was added", async () => {
    const userId = await person("added", Role.ALUMNI);
    const { cookie } = await byLink(email("added"));
    expect(await waitingOf(cookie)).toMatchObject({ userId });
    await github(userId);
    expect(await waitingOf(cookie)).toBeNull();
  });

  it("still connects the app after a link when links are their only way in", async () => {
    const userId = await person("was-github", Role.EPL_PARTNER);
    await github(userId);
    const { cookie } = await byLink(email("was-github"));
    expect(await codeStep(db, SECRET, await waitingOf(cookie))).toMatchObject({ kind: "connect" });
  });

  it("gets no new GitHub account once they have an app", async () => {
    const userId = await person("late", Role.MENTOR);
    expect(await linking(email("late"), "link-account")).toBeUndefined();
    const waiting = await waitingOf((await byLink(email("late"))).cookie);
    await codeStep(db, SECRET, waiting);
    expect(await linking(email("late"), "link-account")).toBeUndefined();
    const now = new Date();
    await enterCode(db, SECRET, waiting, await code(userId, now), now);
    expect(await linking(email("late"), "link-account")).toMatchObject({ error: "github_not_added" });
    // One that was theirs already goes on working.
    expect(await linking(email("late"), "sign-in")).toBeUndefined();
    await resetAuthenticator(db, { actorId: staff, userId });
    expect(await linking(email("late"), "link-account")).toBeUndefined();
  });

  it("gets no second GitHub account", async () => {
    const userId = await person("one-github", Role.MENTOR);
    expect(await linking(email("one-github"), "link-account")).toBeUndefined();
    await github(userId);
    expect(await linking(email("one-github"), "link-account")).toMatchObject({ error: "github_already_added" });
    expect(await linking(email("one-github"), "sign-in")).toBeUndefined();
  });

  it("saves nothing when the session ended just as the right code came in", async () => {
    const userId = await person("ended", Role.MENTOR);
    const nothing = async () => {
      expect(await db.authenticator.findUnique({ where: { userId } })).toMatchObject({ confirmedAt: null, lastStep: 0 });
      expect(await db.backupCode.count({ where: { userId } })).toBe(0);
      expect(await db.auditLog.count({ where: { targetId: userId } })).toBe(0);
    };
    const waiting = await waitingOf((await byLink(email("ended"))).cookie);
    await codeStep(db, SECRET, waiting);
    await db.session.delete({ where: { id: waiting.sessionId } });
    const now = new Date();
    expect(await enterCode(db, SECRET, waiting, await code(userId, now), now)).toMatchObject({ ok: false, status: 409 });
    await nothing();

    const me = { sessionId: await signedIn(userId), userId, email: email("ended") };
    await codeStep(db, SECRET, me);
    await db.session.delete({ where: { id: me.sessionId } });
    expect(await connectApp(db, SECRET, me, await code(userId, now), now)).toMatchObject({ ok: false, status: 409 });
    await nothing();
  });

  it("makes no app for an account that was removed, or a sign-in that ended", async () => {
    const userId = await person("removed", Role.EPL_PARTNER);
    const waiting = await waitingOf((await byLink(email("removed"))).cookie);
    await db.user.update({ where: { id: userId }, data: { status: "CLOSED" } });
    expect(await codeStep(db, SECRET, waiting)).toEqual({ kind: "ended" });
    await db.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
    await db.session.delete({ where: { id: waiting.sessionId } });
    expect(await codeStep(db, SECRET, waiting)).toEqual({ kind: "ended" });
    expect(await db.authenticator.count({ where: { userId } })).toBe(0);
  });

  it("shows the backup codes also when the sign-in can't be counted", async () => {
    const userId = await person("uncounted", Role.EPL_PARTNER);
    const waiting = await waitingOf((await byLink(email("uncounted"))).cookie);
    await codeStep(db, SECRET, waiting);
    const broken = new Proxy(db, {
      get(of, key) {
        if (key === "user") return { findUnique: () => Promise.reject(new Error("No connection")) };
        const value: unknown = Reflect.get(of, key);
        return typeof value === "function" ? value.bind(of) : value;
      },
    });
    const now = new Date();
    // However they typed it.
    const typed = (await code(userId, now)).replace(/^(...)/, "$1-");
    expect(await enterCode(broken, SECRET, waiting, typed, now)).toMatchObject({ ok: true, backupCodes: expect.arrayContaining([expect.any(String)]) });
  });

  it("keeps a backup code when the session ended", async () => {
    const { userId, backupCodes } = await connected("kept");
    const waiting = await waitingOf((await byLink(email("kept"))).cookie);
    await db.session.delete({ where: { id: waiting.sessionId } });
    expect(await enterCode(db, SECRET, waiting, backupCodes[0]!, later())).toMatchObject({ ok: false, status: 409 });
    expect(await db.backupCode.count({ where: { userId, usedAt: null } })).toBe(10);
  });
});

describe("a reset", () => {
  it("ends their app, backup codes and sessions, and says who did it and why", async () => {
    const { userId } = await connected("lost");
    expect(await resetAuthenticator(db, { actorId: userId, userId })).toMatchObject({ ok: false, status: 409 });
    // Someone took this away from them after the page let them in.
    const notAnymore = await person("not-admin", Role.STAFF);
    expect(await resetAuthenticator(db, { actorId: notAnymore, userId })).toMatchObject({ ok: false, status: 403 });
    expect(await db.authenticator.count({ where: { userId } })).toBe(1);
    expect(await resetAuthenticator(db, { actorId: staff, userId, note: "Lost phone, called them" })).toEqual({ ok: true });
    expect(await db.authenticator.count({ where: { userId } })).toBe(0);
    expect(await db.backupCode.count({ where: { userId } })).toBe(0);
    expect(await db.session.count({ where: { userId } })).toBe(0);
    expect(await db.auditLog.findFirst({ where: { action: "user.authenticator_reset", targetId: userId } })).toMatchObject({ actorId: staff, note: "Lost phone, called them" });
    expect(await resetAuthenticator(db, { actorId: staff, userId })).toMatchObject({ ok: false, status: 404 });
    expect(await codeStep(db, SECRET, await waitingOf((await byLink(email("lost"))).cookie))).toMatchObject({ kind: "connect" });
  });
});

it("can't read a secret that belongs to someone else, or with another BETTER_AUTH_SECRET", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const sealed = seal(bytes, "ana", SECRET);
  expect([...unseal(sealed, "ana", SECRET)]).toEqual([1, 2, 3]);
  expect(() => unseal(sealed, "ben", SECRET)).toThrow();
  expect(() => unseal(sealed, "ana", `${SECRET}x`)).toThrow();
  expect(seal(bytes, "ana", SECRET)).not.toBe(sealed);
});
