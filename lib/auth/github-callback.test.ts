// The real GitHub callback route, driven in Node against the local database.
// Better Auth builds the OAuth state with signInSocial; GitHub itself is
// simulated by stubbing fetch for its token and user endpoints. Nothing leaves
// the process.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "../../generated/prisma-node/client";
import { Role } from "../../generated/prisma-node/enums";
import { createAdapter } from "../db";
import { ensureProfile, saveProfile } from "../profiles/service";
import { profileSchema } from "../profiles/validation";
import { type AuthConfig } from "./config";
import { createAuth } from "./create-auth";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { createMemoryStore } from "./rate-limit";
import { type Db } from "./store";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the GitHub callback tests (see .env)");

const BASE = "http://localhost:8787";
const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;

const config: AuthConfig = {
  secret: "test-secret-for-github-callback-tests-0123456789abcdef",
  baseURL: BASE,
  github: { clientId: "sim-client", clientSecret: "sim-secret" },
  bootstrapStaffLogins: [`sim-staff-${RUN}`],
  mailer: { kind: "none" },
  devOutbox: false,
};

const auth = createAuth({ db, config, kv: createMemoryStore(), mailer: { send: async () => {} }, hasStaff: async () => false });

let staffId = "";

type SimProfile = { id: number; login: string; email: string; emailVerified: boolean; name?: string };
let profile: SimProfile = { id: 0, login: "", email: "", emailVerified: false };

const realFetch = globalThis.fetch;

function stubGitHub() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://github.com/login/oauth/access_token") {
      return Response.json({ access_token: "sim-token", token_type: "bearer", scope: "read:user,user:email" });
    }
    if (url === "https://api.github.com/user") {
      return Response.json({
        id: profile.id,
        login: profile.login,
        name: profile.name ?? `Sim ${profile.login}`,
        email: profile.email,
        avatar_url: null,
      });
    }
    if (url === "https://api.github.com/user/emails") {
      return Response.json([{ email: profile.email, primary: true, verified: profile.emailVerified }]);
    }
    if (url.startsWith("https://github.com") || url.startsWith("https://api.github.com")) {
      return new Response("not stubbed", { status: 500 });
    }
    return realFetch(input as RequestInfo, init);
  });
}

/** Starts a GitHub sign-in and returns the state and the cookies Better Auth set. */
async function startGitHubSignIn(): Promise<{ state: string; cookie: string }> {
  const response = await auth.api.signInSocial({
    body: { provider: "github", callbackURL: "/me", errorCallbackURL: "/sign-in" },
    asResponse: true,
  });
  const { url } = (await response.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  if (!state) throw new Error("no state in authorization URL");
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { state, cookie };
}

async function completeCallback(code: string) {
  const { state, cookie } = await startGitHubSignIn();
  return auth.handler(
    new Request(`${BASE}/api/auth/callback/github?code=${code}&state=${encodeURIComponent(state)}`, {
      headers: { cookie },
    }),
  );
}

/** Better Auth sends a relative Location (for example /sign-in?error=...); resolve it against the app origin. */
function locationOf(response: Response): URL {
  return new URL(response.headers.get("location") ?? "", BASE);
}

function simulate(login: string, emailVerified = true): string {
  const email = `${login}-${RUN}@${DOMAIN}`.toLowerCase();
  profile = { id: 900000 + Math.floor(Math.random() * 90000), login, email, emailVerified };
  return email;
}

beforeAll(async () => {
  const staff = await db.user.create({
    data: { name: "callback staff", email: `callback-staff-${RUN}@${DOMAIN}`, emailVerified: true, role: Role.STAFF, staffAccess: { create: EVERY_STAFF_ACCESS } },
  });
  staffId = staff.id;
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await db.invitation.deleteMany({ where: { OR: [{ githubLogin: { contains: RUN } }, { invitedById: { in: ids } }] } });
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("GitHub callback (real Better Auth route, simulated GitHub)", () => {
  it("refuses an uninvited GitHub login and creates no user", async () => {
    const email = simulate(`uninvited-${RUN}`);
    stubGitHub();
    const response = await completeCallback("code-uninvited");
    expect(response.status).toBe(302);
    const location = locationOf(response);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("error")).toBe("sign_in_not_invited");
    expect(await db.user.findUnique({ where: { email } })).toBeNull();
  });

  it("creates the user from an invitation addressed to the GitHub login, stores the login, and signs in", async () => {
    const login = `Invited-${RUN}`;
    const email = simulate(login);
    const invitation = await db.invitation.create({
      data: { githubLogin: login.toLowerCase(), role: Role.FELLOW, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    stubGitHub();
    const response = await completeCallback("code-invited");
    expect(response.status).toBe(302);
    expect(locationOf(response).pathname).toBe("/me");
    expect(response.headers.get("set-cookie") ?? "").toContain("better-auth.session_token");

    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(user.role).toBe("FELLOW");
    expect(user.githubLogin).toBe(login.toLowerCase());
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedById).toBe(user.id);
  });

  it("goes by the number of the GitHub account, also when the login has changed", async () => {
    const login = `renamed-${RUN}`;
    const email = simulate(login);
    const invitation = await db.invitation.create({
      data: { githubLogin: `before-${RUN}`, githubId: String(profile.id), role: Role.FELLOW, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    stubGitHub();
    expect(locationOf(await completeCallback("code-renamed")).pathname).toBe("/me");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedById).toBe(user.id);
  });

  it("keeps an invitation for the GitHub account it was written for", async () => {
    const login = `same-login-${RUN}`;
    const email = simulate(login);
    await db.invitation.create({
      data: { githubLogin: login, githubId: "1", role: Role.FELLOW, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    stubGitHub();
    expect(locationOf(await completeCallback("code-same-login")).searchParams.get("error")).toBe("sign_in_not_invited");
    expect(await db.user.findUnique({ where: { email } })).toBeNull();
  });

  it("grants STAFF to a bootstrap login with no invitation", async () => {
    const login = `sim-staff-${RUN}`;
    const email = simulate(login);
    stubGitHub();
    const response = await completeCallback("code-bootstrap");
    expect(locationOf(response).pathname).toBe("/me");
    expect((await db.user.findUniqueOrThrow({ where: { email } })).role).toBe("STAFF");
  });

  it("refuses a GitHub email that GitHub has not verified, even with a matching invitation", async () => {
    const login = `unverified-${RUN}`;
    const email = simulate(login, false);
    await db.invitation.create({
      data: { email, role: Role.FELLOW, invitedById: staffId, expiresAt: new Date(Date.now() + 86_400_000) },
    });
    stubGitHub();
    const response = await completeCallback("code-unverified");
    expect(locationOf(response).searchParams.get("error")).toBe("sign_in_not_invited");
    expect(await db.user.findUnique({ where: { email } })).toBeNull();
  });

  it.each([
    ["a name", "Ada Lovelace", "Ada Lovelace"],
    ["a blank name", " ", "Kept Name"],
  ])("links GitHub with %s to an account that has one, and a profile editor left open can't undo it", async (label, githubName, kept) => {
    const email = simulate(`link-${label.replaceAll(" ", "-")}-${RUN}`);
    profile.name = githubName;
    const user = await db.user.create({ data: { name: "Kept Name", email, emailVerified: true, role: Role.MENTOR } });
    const open = await ensureProfile(db, user);
    stubGitHub();
    expect(locationOf(await completeCallback("code-link")).pathname).toBe("/me");
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ name: kept, githubLogin: profile.login.toLowerCase() });

    const values = profileSchema.parse({ name: "Kept Name", headline: "", bio: "", pronouns: "", location: "", websiteUrl: "", linkedinUrl: "", githubUrl: "", skills: [], visibility: "PLATFORM" });
    expect(await saveProfile(db, { userId: user.id, values, expectedUpdatedAt: open.updatedAt })).toMatchObject({ ok: false, reason: "stale" });
  });

  it("refuses a GitHub sign-in for an EPL partner, whose account is magic-link only", async () => {
    const login = `partner-gh-${RUN}`;
    const email = simulate(login);
    await db.user.create({ data: { name: "partner", email, emailVerified: true, role: Role.EPL_PARTNER, githubLogin: login } });
    stubGitHub();
    const response = await completeCallback("code-partner");
    expect(locationOf(response).searchParams.get("error")).toBe("sign_in_method_not_allowed");
  });
});
