// Sign-in enforcement against the local Postgres (DATABASE_URL). Uses the real
// Better Auth handler in Node with a capturing mailer. GitHub cannot be reached
// offline, so the GitHub path is driven through the same hook functions Better
// Auth calls, with a simulated GitHub profile. Every fixture is created with a
// per-run suffix and removed in afterAll.

import { EVERY_STAFF_ACCESS, type StaffRole } from "../permissions";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createNodeClient } from "../db-node";
import { Role } from "../../generated/prisma-node/enums";
import { MailerError, type MailMessage, type Mailer } from "../email";
import { readSignInLink, verifyRequest } from "./sign-in-link";
import { type AuthConfig } from "./config";
import { createAuth } from "./create-auth";
import { EMAIL_DAILY_LIMIT_MESSAGE, EMAIL_UNAVAILABLE_MESSAGE, SIGN_IN_BUSY_MESSAGE, isHumanCheckCode } from "./messages";
import { applySignInGrant, methodFromEndpoint, screenSessionCreate, validateUserInfoHook, type HookDeps } from "./hooks";
import { MAGIC_LINK_IP_RULE, createMemoryStore, hashKeyPart } from "./rate-limit";
import { type Db } from "./store";
import { twoSemesters } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the sign-in integration tests (see .env)");

const BASE = "http://localhost:8787";
const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;

const config: AuthConfig = {
  secret: "test-secret-for-sign-in-integration-tests-0123456789",
  baseURL: BASE,
  github: { clientId: "test-github-client", clientSecret: "test-github-secret" },
  bootstrapStaffLogins: [`bootstrap-${RUN}`],
  mailer: { kind: "none" },
  devOutbox: false,
};

const sent: MailMessage[] = [];
const mailer: Mailer = {
  async send(message) {
    sent.push(message);
  },
};

// The hooks and Better Auth read the real clock, the same clock the fixtures use for expiresAt.
// A frozen clock taken at module load would make "expired" fixtures (Date.now() - 1000) look open
// on a slow run, once the suite has taken more than a second.
const now = () => new Date();
const deps: HookDeps = { db, bootstrapStaffLogins: config.bootstrapStaffLogins, hasStaff: async () => false, now };

const kv = createMemoryStore();
const auth = createAuth({ db, config, kv, mailer, now });

/** As if this many people on one network had asked for a link just now. */
const askedFrom = async (ip: string, count: number) => kv.put(`rl:magic-link:ip:${await hashKeyPart(ip)}`, `${count}:${Date.now() + 600_000}`, 600);

const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

async function requestMagicLink(address: string, extraHeaders: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${BASE}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, ...extraHeaders },
      body: JSON.stringify({ email: address, callbackURL: "/" }),
    }),
  );
}

/** An open invitation for this address. Nobody gets a link without one. */
async function invite(address: string, role: Role = Role.EPL_PARTNER) {
  return db.invitation.create({
    data: { email: address, role, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
  });
}

function linkFrom(message: MailMessage): string {
  const match = message.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error("no link in message");
  return match[0];
}

/** Opens the link from the email and presses the button there. */
async function followLink(url: string) {
  const link = readSignInLink((name) => new URL(url).searchParams.get(name));
  if (!link) throw new Error("the email's link has no token");
  return auth.handler(verifyRequest(new Request(`${BASE}/api/sign-in-link`, { method: "POST", headers: { origin: BASE } }), link));
}

async function latestLinkFor(address: string): Promise<string> {
  const message = [...sent].reverse().find((m) => m.to === address);
  if (!message) throw new Error(`no message sent to ${address}`);
  return linkFrom(message);
}

/** What a right code does after the link (email-codes-db.test.ts has the code itself). */
const typedTheirCode = (userId: string) => db.session.updateMany({ where: { userId }, data: { needsCode: false } });

/** Applies a grant for a fresh session, as the session-create hook does. */
async function grant(userId: string, method: "github" | "magic-link", runDeps: HookDeps = deps) {
  const session = await db.session.create({ data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
  await applySignInGrant(runDeps, { userId, method, sessionId: session.id });
  return session;
}

async function newUser(name: string, role: Role | null, extra: { githubLogin?: string; status?: "ACTIVE" | "SUSPENDED"; emailVerified?: boolean } = {}) {
  return db.user.create({
    omit: { email: false },
    data: {
      name,
      email: email(name),
      role,
      emailVerified: extra.emailVerified ?? true,
      githubLogin: extra.githubLogin ?? null,
      status: extra.status ?? "ACTIVE",
      ...(role === "STAFF" ? { staffAccess: { create: EVERY_STAFF_ACCESS } } : {}),
    },
  });
}

let staffId = "";
let orgId = "";
let cohortId = "";

beforeAll(async () => {
  const staff = await newUser("staff", Role.STAFF);
  staffId = staff.id;
  const org = await db.organization.create({
    data: { name: `Test Org ${RUN}`, slug: `test-org-${RUN}`, kind: "EMPLOYER" },
  });
  orgId = org.id;
  const cohort = await db.cohort.create({
    data: { name: `Test Cohort ${RUN}`, ...twoSemesters(`test-cohort-${RUN}`) },
  });
  cohortId = cohort.id;
});

afterAll(async () => {
  const testUsers = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } }, select: { id: true } });
  const userIds = testUsers.map((u) => u.id);
  await db.invitation.deleteMany({
    where: { OR: [{ email: { endsWith: `-${RUN}@${DOMAIN}` } }, { githubLogin: { contains: RUN } }, { invitedById: { in: userIds } }] },
  });
  await db.auditLog.deleteMany({
    where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: userIds } }, { targetId: { in: [orgId, cohortId] } }] },
  });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.organization.deleteMany({ where: { id: orgId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await prisma.$disconnect();
});

describe("magic link: request", () => {
  it("answers an uninvited address the same as an invited one, but makes no link and sends nothing", async () => {
    const [invited, stranger] = [email("on-the-list"), email("stranger-email")];
    await invite(invited);
    const [yes, no] = [await requestMagicLink(invited), await requestMagicLink(stranger)];
    expect([no.status, await no.text()]).toEqual([yes.status, await yes.text()]);
    expect(yes.status).toBe(200);
    expect(sent.filter((m) => m.to === invited)).toHaveLength(1);
    expect(sent.some((m) => m.to === stranger)).toBe(false);
    expect(await db.verification.count({ where: { value: { contains: stranger } } })).toBe(0);
    expect(await db.user.findUnique({ where: { email: stranger } })).toBeNull();
  });

  it("sends nothing to an account without a role", async () => {
    const { email: address } = await newUser("no-role", null);
    expect((await requestMagicLink(address)).status).toBe(200);
    expect(sent.some((m) => m.to === address)).toBe(false);
  });

  it("lets an account without a role in once they are invited", async () => {
    const newcomer = await newUser("now-a-mentor", null);
    await invite(newcomer.email, Role.MENTOR);
    await requestMagicLink(newcomer.email);
    const verify = await followLink(await latestLinkFor(newcomer.email));
    expect(verify.headers.get("set-cookie")).toContain("better-auth.session_token");
    expect((await db.user.findUniqueOrThrow({ where: { id: newcomer.id } })).role).toBe("MENTOR");
  });

  it("refuses a fellow before any email is sent, with the GitHub message", async () => {
    const fellow = await newUser("fellow", Role.FELLOW);
    const before = sent.length;
    const response = await requestMagicLink(fellow.email);
    expect(response.status).toBe(403);
    const body = (await response.json()) as { code: string; message: string };
    expect(body.code).toBe("sign_in_method_not_allowed");
    expect(body.message).toBe("Fellow accounts sign in with GitHub. Use the GitHub option instead.");
    expect(sent.length).toBe(before);
  });

  it("refuses a suspended mentor", async () => {
    const mentor = await newUser("suspended", Role.MENTOR, { status: "SUSPENDED" });
    const response = await requestMagicLink(mentor.email);
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("account_suspended");
  });

  it("refuses an invitation for a GitHub-only role sent to an email", async () => {
    const address = email("invited-staff");
    await db.invitation.create({
      data: { email: address, role: Role.STAFF, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    const response = await requestMagicLink(address);
    expect(response.status).toBe(403);
    expect(sent.some((m) => m.to === address)).toBe(false);
  });

  it("rate limits the sixth request for one address in the window, and sends nothing for it", async () => {
    const address = email("ratelimit");
    await invite(address);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await requestMagicLink(address, { "cf-connecting-ip": `10.0.0.${i}` })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent.filter((m) => m.to === address)).toHaveLength(5);
  });
});

describe("magic link: the check that a person is asking", () => {
  const checked = createAuth({ db, config: { ...config, turnstile: { siteKey: "made-up-site-key", secretKey: "made-up-secret" } }, kv, mailer, now });
  const ask = (address: string, token?: string) =>
    checked.handler(
      new Request(`${BASE}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE, ...(token ? { "x-captcha-response": token } : {}) },
        body: JSON.stringify({ email: address, callbackURL: "/" }),
      }),
    );
  /** Cloudflare, which knows one good token. */
  const cloudflare = () =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
      const { secret, response } = JSON.parse(String(init?.body)) as { secret: string; response: string };
      return Response.json({ success: secret === "made-up-secret" && response === "good" });
    });
  afterEach(() => void vi.restoreAllMocks());

  it("sends a link with a good token, and counts only the requests that have one", async () => {
    const address = email("checked");
    await invite(address);
    const spy = cloudflare();
    for (let i = 0; i < 6; i += 1) expect((await ask(address)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
    for (let i = 0; i < 6; i += 1) {
      const refused = await ask(address, "bad");
      expect(refused.status).toBe(403);
      expect(isHumanCheckCode(((await refused.json()) as { code: string }).code)).toBe(true);
    }
    expect(sent.some((m) => m.to === address)).toBe(false);
    expect((await ask(address, "good")).status).toBe(200);
    expect(sent.filter((m) => m.to === address)).toHaveLength(1);
  });

  it("sends nothing when Cloudflare doesn't answer", async () => {
    const address = email("unchecked");
    await invite(address);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("no network"));
    expect((await ask(address, "good")).status).toBe(500);
    expect(sent.some((m) => m.to === address)).toBe(false);
  });

  it("asks for the check nowhere else", async () => {
    const response = await checked.handler(new Request(`${BASE}/api/auth/get-session`, { headers: { origin: BASE } }));
    expect(response.status).toBe(200);
  });
});

describe("opened at another address than BETTER_AUTH_URL", () => {
  const HOME = "http://my-computer:8787";

  async function signOut(openedAtAnyAddress: boolean, opened: string, origin: string) {
    const at = createAuth({ db, config, kv, mailer, now, openedAtAnyAddress });
    // Better Auth leaves this check out when it sees a test running.
    (await at.$context).skipOriginCheck = false;
    const response = await at.handler(new Request(`${opened}/api/auth/sign-out`, { method: "POST", headers: { origin, cookie: "a=b", "content-type": "application/json" }, body: "{}" }));
    return response.status;
  }

  it("signs out on your own computer, but not for a page of another site", async () => {
    expect(await signOut(true, HOME, HOME)).toBe(200);
    expect(await signOut(true, BASE, BASE)).toBe(200);
    expect(await signOut(true, HOME, "http://evil.example")).toBe(403);
  });

  it("is refused everywhere else", async () => {
    expect(await signOut(false, BASE, BASE)).toBe(200);
    expect(await signOut(false, HOME, HOME)).toBe(403);
  });
});

describe("suspended after they signed in", () => {
  const ask = (path: string, cookie: string, body?: object) =>
    auth.handler(new Request(`${BASE}/api/auth${path}`, { method: body ? "POST" : "GET", headers: { origin: BASE, cookie, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) }));

  async function signedIn(name: string) {
    const address = email(name);
    await invite(address);
    await requestMagicLink(address);
    const verified = await followLink(await latestLinkFor(address));
    const cookie = verified.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const user = await db.user.findUniqueOrThrow({ where: { email: address } });
    await typedTheirCode(user.id);
    const suspend = (status: "ACTIVE" | "SUSPENDED") => db.user.update({ where: { id: user.id }, data: { status } });
    return { user, cookie, suspend };
  }

  const PATHS: [string, object?][] = [["/list-sessions"], ["/list-accounts"], ["/account-info"], ["/update-session", {}], ["/revoke-sessions", {}], ["/revoke-other-sessions", {}], ["/revoke-session", { token: "x" }], ["/unlink-account", { providerId: "github" }], ["/link-social", { provider: "github" }], ["/get-access-token", { providerId: "github" }], ["/refresh-token", { providerId: "github" }]];

  it("closes every path that uses a session", async () => {
    const { user, cookie, suspend } = await signedIn("closed-later");
    expect((await ask("/list-sessions", cookie)).status).toBe(200);
    await suspend("SUSPENDED");
    for (const [path, body] of PATHS) {
      const response = await ask(path, cookie, body);
      expect([path, response.status, ((await response.json()) as { code?: string }).code]).toEqual([path, 403, "account_suspended"]);
    }
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it("says that nobody is signed in, and works again when they're let back in", async () => {
    const { user, cookie, suspend } = await signedIn("back-again");
    const who = async () => ((await (await ask("/get-session", cookie)).json()) as { user: { id: string } } | null)?.user.id ?? null;
    expect(await who()).toBe(user.id);
    await suspend("SUSPENDED");
    expect(await who()).toBeNull();
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    await suspend("ACTIVE");
    expect(await who()).toBe(user.id);
  });

  it("still lets them sign out", async () => {
    const { user, cookie, suspend } = await signedIn("leaving");
    await suspend("SUSPENDED");
    expect((await ask("/sign-out", cookie, {})).status).toBe(200);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
  });
});

describe("magic link: email failures", () => {
  function authWithFailingMailer(error: unknown) {
    const failing: Mailer = {
      async send() {
        throw error;
      },
    };
    return createAuth({ db, config, kv: createMemoryStore(), mailer: failing, now });
  }

  async function requestWith(failingAuth: ReturnType<typeof createAuth>, address: string) {
    return failingAuth.handler(
      new Request(`${BASE}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE },
        body: JSON.stringify({ email: address, callbackURL: "/" }),
      }),
    );
  }

  it("tells the person when the daily sending limit is used up", async () => {
    await invite(email("daily"));
    const response = await requestWith(authWithFailingMailer(new MailerError("daily_limit", "E_DAILY_LIMIT_EXCEEDED")), email("daily"));
    expect(response.status).toBe(503);
    const body = (await response.json()) as { code: string; message: string };
    expect(body).toMatchObject({ code: "email_daily_limit", message: EMAIL_DAILY_LIMIT_MESSAGE });
  });

  it("answers an unexpected mailer error with the generic email message and no detail", async () => {
    await invite(email("unexpected"));
    const response = await requestWith(authWithFailingMailer(new Error("secret provider detail")), email("unexpected"));
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ code: "email_unavailable", message: EMAIL_UNAVAILABLE_MESSAGE });
    expect(text).not.toContain("secret provider detail");
    expect(text).not.toContain("token=");
  });
});

describe("magic link: per-IP limit", () => {
  it("lets a full room in from one client IP, and refuses the one after that", async () => {
    const venue = { "cf-connecting-ip": "203.0.113.77" };
    await askedFrom("203.0.113.77", MAGIC_LINK_IP_RULE.max - 1);
    expect((await requestMagicLink(email("ip-last"), venue)).status).toBe(200);
    expect((await requestMagicLink(email("ip-over"), venue)).status).toBe(429);
  });

  it("does not tell someone to wait 15 minutes when the limit could not be counted", async () => {
    const busy = createAuth({ db, config, kv: { ...kv, consume: () => ({ allowed: false, retryAfterSeconds: 1, busy: true }) }, mailer, now });
    const response = await busy.handler(
      new Request(`${BASE}/api/auth/sign-in/magic-link`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: email("busy"), callbackURL: "/" }) }),
    );
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ code: "sign_in_busy", message: SIGN_IN_BUSY_MESSAGE });
  });
});

describe("names", () => {
  it("does not take a name from whoever asked for the link", async () => {
    const address = email("named-by-stranger");
    await invite(address);
    await auth.handler(
      new Request(`${BASE}/api/auth/sign-in/magic-link`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: address, name: "x".repeat(5000), callbackURL: "/" }) }),
    );
    await followLink(await latestLinkFor(address));
    expect((await db.user.findUniqueOrThrow({ where: { email: address } })).name).toBe("");
  });

  it("does not answer Better Auth's own update endpoint", async () => {
    const address = email("updater");
    await invite(address);
    await requestMagicLink(address);
    const verified = await followLink(await latestLinkFor(address));
    const cookie = verified.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const update = await auth.handler(
      new Request(`${BASE}/api/auth/update-user`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie }, body: JSON.stringify({ name: "Someone Else", image: "https://example.com/x.png" }) }),
    );
    expect(update.status).toBe(404);
    expect(await db.user.findUniqueOrThrow({ where: { email: address } })).toMatchObject({ name: "", image: null });
  });

  it("takes GitHub's name, and a blank one does not replace theirs", async () => {
    const { create, update } = auth.options.databaseHooks!.user!;
    const github = { path: "/callback/:id", params: { id: "github" } } as never;
    expect(await create!.before!({ name: " Ada \n Lovelace " } as never, github)).toMatchObject({ data: { name: "Ada Lovelace" } });
    expect(await update!.before!({ name: "Ada", image: "a" }, github)).toEqual({ data: { name: "Ada", image: "a" } });
    expect(await update!.before!({ name: " ", image: "a" }, github)).toStrictEqual({ data: { name: undefined, image: "a" } });
  });
});

describe("magic link: limit order", () => {
  it("checks the source IP before the address, so a blocked IP cannot use up an address's allowance", async () => {
    const victim = email("ip-first-victim");
    const attackerIp = { "cf-connecting-ip": "203.0.113.78" };
    await askedFrom("203.0.113.78", MAGIC_LINK_IP_RULE.max);
    // The IP is at its limit, so these are refused on the IP and must not debit the victim's allowance.
    for (let i = 0; i < 5; i += 1) {
      expect((await requestMagicLink(victim, attackerIp)).status).toBe(429);
    }
    expect((await requestMagicLink(victim, { "cf-connecting-ip": "203.0.113.79" })).status).toBe(200);
  });
});

describe("magic link: invitations", () => {
  it("an invited partner gets the role, the invitation is accepted, and audit rows are written", async () => {
    const address = email("partner");
    const invitation = await db.invitation.create({
      data: {
        email: address,
        role: Role.EPL_PARTNER,
        organizationId: orgId,
        invitedById: staffId,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    expect((await requestMagicLink(address)).status).toBe(200);
    const verify = await followLink(await latestLinkFor(address));
    expect(verify.status).toBe(302);

    const user = await db.user.findUniqueOrThrow({ where: { email: address } });
    expect(user.role).toBe("EPL_PARTNER");
    expect(user.emailVerified).toBe(true);

    const accepted = await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(accepted.acceptedAt).not.toBeNull();
    expect(accepted.acceptedById).toBe(user.id);

    const membership = await db.organizationMembership.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId: orgId } },
    });
    expect(membership).not.toBeNull();

    const audit = await db.auditLog.findMany({ where: { targetId: { in: [user.id, invitation.id] } } });
    expect(audit.map((row) => row.action).sort()).toEqual(["invitation.accepted", "user.role_changed"]);
    const roleChange = audit.find((row) => row.action === "user.role_changed");
    expect(roleChange?.metadata).toMatchObject({ from: null, to: "EPL_PARTNER", source: "invitation" });
  });

  it("an invitation is not accepted twice: someone whose role was taken away needs a new one", async () => {
    const address = email("partner-again");
    const invitation = await db.invitation.create({
      data: { email: address, role: Role.EPL_PARTNER, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    await requestMagicLink(address);
    await followLink(await latestLinkFor(address));
    expect((await db.user.findUniqueOrThrow({ where: { email: address } })).role).toBe("EPL_PARTNER");

    // Take the role away by hand, then ask for a link again. The invitation is already accepted, so there is none.
    await db.user.update({ where: { email: address }, data: { role: null } });
    const before = sent.length;
    await requestMagicLink(address);
    expect(sent.length).toBe(before);
    expect((await db.user.findUniqueOrThrow({ where: { email: address } })).role).toBeNull();
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedAt).not.toBeNull();
  });

  it("a revoked invitation grants nothing", async () => {
    const address = email("revoked");
    await db.invitation.create({
      data: {
        email: address,
        role: Role.EPL_PARTNER,
        invitedById: staffId,
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: new Date(),
      },
    });
    await requestMagicLink(address);
    expect(sent.some((m) => m.to === address)).toBe(false);
  });

  it("an expired invitation grants nothing", async () => {
    const address = email("expired");
    await db.invitation.create({
      data: { email: address, role: Role.EPL_PARTNER, invitedById: staffId, expiresAt: new Date(Date.now() - 1000) },
    });
    await requestMagicLink(address);
    expect(sent.some((m) => m.to === address)).toBe(false);
  });
});

describe("magic link: opened by something else first", () => {
  it("still works after a mail system has opened it", async () => {
    const address = email("scanned");
    await invite(address);
    await requestMagicLink(address);
    const link = await latestLinkFor(address);
    // Better Auth has nothing at the address in the email, so opening it can't use it up.
    expect(new URL(link).pathname).toBe("/sign-in/confirm");
    expect((await auth.handler(new Request(link))).status).toBe(404);
    expect((await followLink(link)).headers.getSetCookie().join()).toContain("session_token");
    // Once is still once.
    expect((await followLink(link)).headers.get("location")).toContain("error=INVALID_TOKEN");
  });
});

describe("magic link: verify-time check", () => {
  it("refuses a link whose invitation was revoked after it was sent, and makes no account", async () => {
    const address = email("revoked-after");
    const invitation = await invite(address);
    await requestMagicLink(address);
    await db.invitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
    const verify = await followLink(await latestLinkFor(address));
    expect(new URL(verify.headers.get("location") ?? "").searchParams.get("error")).toBe("sign_in_not_invited");
    expect(await db.user.findUnique({ where: { email: address } })).toBeNull();
  });

  it("refuses a link whose account changed role after the link was sent, with a redirect", async () => {
    const address = email("changed");
    const mentor = await newUser("changed", Role.MENTOR);
    expect((await requestMagicLink(address)).status).toBe(200);
    const link = await latestLinkFor(address);

    await db.user.update({ where: { id: mentor.id }, data: { role: "FELLOW" } });
    const verify = await followLink(link);
    expect(verify.status).toBe(302);
    const location = new URL(verify.headers.get("location") ?? "");
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("error")).toBe("sign_in_method_not_allowed");
    expect(verify.headers.get("set-cookie") ?? "").not.toContain("better-auth.session_token=");
  });

  it("never redirects a refusal to an external errorCallbackURL", async () => {
    const address = email("openredirect");
    const mentor = await newUser("openredirect", Role.MENTOR);
    expect((await requestMagicLink(address)).status).toBe(200);
    const link = new URL(await latestLinkFor(address));
    await db.user.update({ where: { id: mentor.id }, data: { role: "FELLOW" } });

    link.searchParams.set("errorCallbackURL", "https://evil.example/phish");
    const verify = await followLink(link.toString());
    expect(verify.status).toBe(302);
    const location = new URL(verify.headers.get("location") ?? "", BASE);
    expect(location.origin).toBe(BASE);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("error")).toBe("sign_in_method_not_allowed");
  });

  it("keeps a same-origin errorCallbackURL with its next parameter", async () => {
    const address = email("retrypath");
    const mentor = await newUser("retrypath", Role.MENTOR);
    expect((await requestMagicLink(address)).status).toBe(200);
    const link = new URL(await latestLinkFor(address));
    await db.user.update({ where: { id: mentor.id }, data: { role: "FELLOW" } });

    link.searchParams.set("errorCallbackURL", "/sign-in?next=%2Fdirectory");
    const verify = await followLink(link.toString());
    const location = new URL(verify.headers.get("location") ?? "", BASE);
    expect(location.origin).toBe(BASE);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/directory");
    expect(location.searchParams.get("error")).toBe("sign_in_method_not_allowed");
  });
});

describe("GitHub path (simulated profile, real database)", () => {
  const profile = (login: string, extra: Record<string, unknown> = {}) => ({ login, ...extra });
  const oauth = (login: string | null, action: "create-user" | "link-account" | "sign-in") => ({
    action,
    method: "oauth",
    oauth: { providerId: "github", profile: login ? profile(login) : {} },
  });

  it("refuses an uninvited GitHub login at create-user, before any row is written", async () => {
    const login = `stranger-${RUN}`;
    const address = email("stranger");
    const result = await validateUserInfoHook(deps, {
      user: { email: address, emailVerified: true },
      source: oauth(login, "create-user"),
    });
    expect(result).toMatchObject({ error: "sign_in_not_invited" });
    expect(await db.user.findUnique({ where: { email: address } })).toBeNull();
  });

  it("allows the bootstrap login and grants STAFF with an audit row", async () => {
    const login = `bootstrap-${RUN}`;
    const address = email("bootstrap");
    expect(
      await validateUserInfoHook(deps, { user: { email: address, emailVerified: true }, source: oauth(login, "create-user") }),
    ).toBeUndefined();
    const user = await db.user.create({ data: { name: "bootstrap", email: address, emailVerified: true, githubLogin: login } });
    await grant(user.id, "github");
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("STAFF");
    const audit = await db.auditLog.findFirst({ where: { targetId: user.id, action: "user.role_changed" } });
    expect(audit?.metadata).toMatchObject({ from: null, to: "STAFF", source: "bootstrap", method: "github" });
    // With everything, because nobody else could give it to them.
    expect(await db.staffAccess.findUnique({ where: { userId: user.id } })).toMatchObject(EVERY_STAFF_ACCESS);
  });

  it("lets nobody in from the bootstrap list once somebody on staff can sign in", async () => {
    const staff = await newUser("staff-in", Role.STAFF);
    await db.account.create({ data: { userId: staff.id, providerId: "github", accountId: `staff-in-${RUN}` } });
    const result = await validateUserInfoHook({ ...deps, hasStaff: undefined }, { user: { email: email("late"), emailVerified: true }, source: oauth(`bootstrap-${RUN}`, "create-user") });
    expect(result).toMatchObject({ error: "sign_in_not_invited" });
  });

  it("counts an invitation only while its sender could give that role", async () => {
    const sender = await newUser("sender", Role.STAFF);
    const login = `sent-${RUN}`;
    const invitation = await db.invitation.create({ data: { githubLogin: login, role: Role.FELLOW, invitedById: sender.id, expiresAt: new Date(Date.now() + 86_400_000) } });
    const asked = () => validateUserInfoHook(deps, { user: { email: email("sent"), emailVerified: true }, source: oauth(login, "create-user") });
    expect(await asked()).toBeUndefined();
    for (const staffRoles of [[], ["WEB_DEV"], ["PROGRAM"]] as StaffRole[][]) {
      await db.staffAccess.update({ where: { userId: sender.id }, data: { staffRoles } });
      expect(await asked()).toMatchObject({ error: "sign_in_not_invited" });
    }
    await db.staffAccess.update({ where: { userId: sender.id }, data: { staffRoles: ["COHORT_MANAGER"] } });
    expect(await asked()).toBeUndefined();
    await db.user.update({ where: { id: sender.id }, data: { status: "SUSPENDED" } });
    expect(await asked()).toMatchObject({ error: "sign_in_not_invited" });

    // Another one for the same person still counts.
    await db.invitation.create({ data: { githubLogin: login, role: Role.MENTOR, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) } });
    const user = await db.user.create({ data: { name: "sent", email: email("sent"), emailVerified: true, githubLogin: login } });
    await grant(user.id, "github");
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("MENTOR");
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedAt).toBeNull();
  });

  it("accepts an invitation addressed to the GitHub login and grants the role", async () => {
    const login = `fellow-${RUN}`;
    const address = email("fellow-gh");
    const invitation = await db.invitation.create({
      data: { githubLogin: login, role: Role.FELLOW, cohortId, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    expect(
      await validateUserInfoHook(deps, { user: { email: address, emailVerified: true }, source: oauth(login, "create-user") }),
    ).toBeUndefined();
    const user = await db.user.create({ data: { name: "fellow-gh", email: address, emailVerified: true, githubLogin: login } });
    expect(await screenSessionCreate(deps, { userId: user.id, method: "github" })).toBeNull();
    await grant(user.id, "github");

    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("FELLOW");
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedById).toBe(user.id);
    expect(await db.cohortMembership.findUnique({ where: { userId_cohortId: { userId: user.id, cohortId } } })).toMatchObject({
      role: "FELLOW",
    });
  });

  it("refuses a GitHub link to an existing account without a role and with no invitation", async () => {
    const newcomer = await newUser("no-role-gh", null);
    const result = await validateUserInfoHook(deps, {
      user: { id: newcomer.id, email: newcomer.email, emailVerified: true },
      source: oauth(`no-role-gh-${RUN}`, "link-account"),
    });
    expect(result).toMatchObject({ error: "sign_in_not_invited" });
    expect(await db.account.count({ where: { userId: newcomer.id } })).toBe(0);
  });

  it("allows a GitHub link for a verified mentor and keeps the role", async () => {
    const mentor = await newUser("mentor-gh", Role.MENTOR);
    expect(
      await validateUserInfoHook(deps, {
        user: { id: mentor.id, email: mentor.email, emailVerified: true },
        source: oauth(`mentor-gh-${RUN}`, "link-account"),
      }),
    ).toBeUndefined();
    expect(await screenSessionCreate(deps, { userId: mentor.id, method: "github" })).toBeNull();
    await grant(mentor.id, "github");
    expect((await db.user.findUniqueOrThrow({ where: { id: mentor.id } })).role).toBe("MENTOR");
  });

  it("refuses an EPL partner signing in with GitHub", async () => {
    const partner = await newUser("partner-gh", Role.EPL_PARTNER, { githubLogin: `partner-gh-${RUN}` });
    const result = await validateUserInfoHook(deps, {
      user: { id: partner.id, email: partner.email, emailVerified: true },
      source: oauth(`partner-gh-${RUN}`, "sign-in"),
    });
    expect(result).toMatchObject({ error: "sign_in_method_not_allowed" });
  });

  it("refuses a suspended user at sign-in with GitHub", async () => {
    const suspended = await newUser("suspended-gh", Role.ALUMNI, { status: "SUSPENDED", githubLogin: `sus-${RUN}` });
    const result = await validateUserInfoHook(deps, {
      user: { id: suspended.id, email: suspended.email, emailVerified: true },
      source: oauth(`sus-${RUN}`, "sign-in"),
    });
    expect(result).toMatchObject({ error: "account_suspended" });
  });

  it("does not trust an unverified GitHub email for invitation matching", async () => {
    const address = email("unverified-gh");
    await db.invitation.create({
      data: { email: address, role: Role.FELLOW, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    const result = await validateUserInfoHook(deps, {
      user: { email: address, emailVerified: false },
      source: oauth(`unverified-${RUN}`, "create-user"),
    });
    expect(result).toMatchObject({ error: "sign_in_not_invited" });
  });

  it("maps the callback endpoint to the GitHub method and nothing else", () => {
    expect(methodFromEndpoint({ path: "/callback/:id", params: { id: "github" } })).toBe("github");
    expect(methodFromEndpoint({ path: "/callback/github" })).toBe("github");
    expect(methodFromEndpoint({ path: "/callback/:id", params: { id: "google" } })).toBeNull();
    expect(methodFromEndpoint({ path: "/magic-link/verify" })).toBe("magic-link");
    expect(methodFromEndpoint({ path: "/update-user" })).toBeNull();
    expect(methodFromEndpoint(null)).toBeNull();
  });

  it("wires the policy into Better Auth (the gate and the githubLogin guard are the ones tested here)", () => {
    expect(typeof auth.options.user?.validateUserInfo).toBe("function");
    expect(typeof auth.options.databaseHooks?.user?.update?.before).toBe("function");
    expect(auth.options.socialProviders?.github).toBeDefined();
  });

  it("refuses a client-side write to githubLogin, but allows the OAuth callback to write it", async () => {
    const user = await newUser("guard", Role.MENTOR);
    const before = auth.options.databaseHooks?.user?.update?.before;
    if (!before) throw new Error("update hook missing");
    const data = { githubLogin: "someone-else" };
    await expect(before(data, { path: "/update-user" } as never)).rejects.toThrow(/cannot be changed/);
    await expect(before(data, { path: "/callback/:id", params: { id: "github" } } as never)).resolves.toBeUndefined();
    expect(user.id).toBeTruthy();
  });
});

describe("grant: invitation claim", () => {
  it("does not claim an invitation that expires between the screen and the claim", async () => {
    const address = email("expires-mid-grant");
    const base = Date.now();
    const invitation = await db.invitation.create({
      data: { email: address, role: Role.EPL_PARTNER, invitedById: staffId, expiresAt: new Date(base + 3_600_000) },
    });
    const newcomer = await newUser("expires-mid-grant", null);

    // applySignInGrant reads the clock once for the screen (findOpenInvitation) and once for the claim.
    // The second reading is past the invitation's expiry, so the claim must refuse it.
    let reads = 0;
    const racing: HookDeps = {
      ...deps,
      now: () => {
        reads += 1;
        return reads === 1 ? new Date(base) : new Date(base + 7_200_000);
      },
    };
    await grant(newcomer.id, "magic-link", racing);

    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedAt).toBeNull();
    expect((await db.user.findUniqueOrThrow({ where: { id: newcomer.id } })).role).toBeNull();
  });
});

describe("grant: first-grant rule", () => {
  it("a role granted by a concurrent sign-in is not overwritten, and the invitation stays open", async () => {
    const address = email("first-grant");
    const invitation = await db.invitation.create({
      data: { email: address, role: Role.EPL_PARTNER, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    const newcomer = await newUser("first-grant", null);

    // Simulates a concurrent sign-in that commits its MENTOR grant after this grant has read the row without a role.
    const racingDb = new Proxy(db, {
      get(target, prop) {
        if (prop === "$transaction") {
          return async (fn: Parameters<Db["$transaction"]>[0], options?: unknown) => {
            await target.user.update({ where: { id: newcomer.id }, data: { role: "MENTOR" } });
            return (target.$transaction as (...args: unknown[]) => unknown)(fn, options);
          };
        }
        return Reflect.get(target, prop);
      },
    }) as unknown as Db;

    await grant(newcomer.id, "magic-link", { ...deps, db: racingDb });

    expect((await db.user.findUniqueOrThrow({ where: { id: newcomer.id } })).role).toBe("MENTOR");
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedAt).toBeNull();
  });
});

describe("grant: sessions", () => {
  it("a role grant retires the earlier sessions and keeps the one being created", async () => {
    const newcomer = await newUser("retire-sessions", null);
    const earlier = await db.session.create({
      data: { userId: newcomer.id, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) },
    });
    await db.invitation.create({
      data: { email: newcomer.email, role: Role.MENTOR, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });

    const created = await grant(newcomer.id, "magic-link");

    expect((await db.user.findUniqueOrThrow({ where: { id: newcomer.id } })).role).toBe("MENTOR");
    expect(await db.session.findUnique({ where: { id: earlier.id } })).toBeNull();
    expect(await db.session.findUnique({ where: { id: created.id } })).not.toBeNull();
    expect(await db.session.count({ where: { userId: newcomer.id } })).toBe(1);
  });
});

describe("a session from before accounts were by invitation only", () => {
  const DAY = 86_400_000;

  /** Visits with a session that is old enough for Better Auth to move its end date. */
  async function endDateAfterAVisit(name: string, role: Role | null) {
    const address = email(name);
    await invite(address);
    await requestMagicLink(address);
    const cookie = (await followLink(await latestLinkFor(address))).headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const user = await db.user.update({ where: { email: address }, data: { role } });
    const { id } = await db.session.findFirstOrThrow({ where: { userId: user.id } });
    const end = new Date(Date.now() + 2 * DAY);
    await typedTheirCode(user.id);
    await db.session.update({ where: { id }, data: { expiresAt: end } });
    const response = await auth.handler(new Request(`${BASE}/api/auth/get-session`, { headers: { origin: BASE, cookie } }));
    expect(((await response.json()) as { user: { id: string } } | null)?.user.id).toBe(user.id);
    return { end, after: (await db.session.findUniqueOrThrow({ where: { id } })).expiresAt };
  }

  it("still ends on the day it had, for an account without a role, however often they come back", async () => {
    const { end, after } = await endDateAfterAVisit("old-no-role", null);
    expect(after).toEqual(end);
  });

  it("goes on for someone who has an account", async () => {
    const { end, after } = await endDateAfterAVisit("still-here", Role.MENTOR);
    expect(after.getTime()).toBeGreaterThan(end.getTime() + 4 * DAY);
  });
});

describe("grant: refusal at claim time", () => {
  it("returns a refusal when the invitation expires mid-grant and a GitHub sign-in has no other grant", async () => {
    const login = `expires-gh-${RUN}`;
    const address = email("expires-gh");
    const base = Date.now();
    await db.invitation.create({
      data: { githubLogin: login, role: Role.FELLOW, cohortId, invitedById: staffId, expiresAt: new Date(base + 3_600_000) },
    });
    const user = await db.user.create({ data: { name: "expires-gh", email: address, emailVerified: true, githubLogin: login } });
    const session = await db.session.create({
      data: { userId: user.id, token: randomUUID(), expiresAt: new Date(base + 86_400_000) },
    });

    // First reading: the screen sees the invitation. Later readings are past its expiry.
    let reads = 0;
    const racing: HookDeps = {
      ...deps,
      now: () => {
        reads += 1;
        return reads === 1 ? new Date(base) : new Date(base + 7_200_000);
      },
    };
    const refusal = await applySignInGrant(racing, { userId: user.id, method: "github", sessionId: session.id });

    expect(refusal).toMatchObject({ code: "sign_in_not_invited" });
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBeNull();
  });
});
