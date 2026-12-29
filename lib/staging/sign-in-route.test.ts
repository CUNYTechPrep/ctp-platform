// Who may become a made-up person. The route asks each time, so somebody who was let in before counts for nothing.

import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/staging/sign-in/route";

const { session, signIn, settings, writeAudit } = vi.hoisted(() => ({ session: vi.fn(), signIn: vi.fn(), settings: vi.fn(), writeAudit: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ forbidden: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: settings }));
vi.mock("@/lib/auth/runtime", () => ({ withAuth: (work: (auth: object, db: object) => unknown) => work({}, {}) }));
vi.mock("@/lib/auth/session", () => ({ loadSession: session }));
vi.mock("@/lib/admin/write-audit", () => ({ writeAudit }));
vi.mock("@/lib/auth/local-sign-in", () => ({ signInOnStaging: signIn }));

const AT = "https://ctp-platform-staging.example.workers.dev";
const STAGING = { WORKER_NAME: "ctp-platform-staging", SAMPLE_PEOPLE: "1", BETTER_AUTH_URL: AT };
const pick = (origin = AT) => POST(new Request(`${AT}/api/staging/sign-in`, { method: "POST", headers: { origin }, body: new URLSearchParams({ email: "carlos.benitez@example.com" }) }));
const me = (roles: string[], { githubLogin = "made-up" as string | null, dropped = false } = {}) => session.mockResolvedValue({ user: { id: "me", roles, githubLogin, dropped } });

beforeEach(() => {
  vi.clearAllMocks();
  settings.mockResolvedValue(STAGING);
  signIn.mockResolvedValue("theirs=1");
  writeAudit.mockResolvedValue({ id: "entry" });
});

it.each(["FELLOW", "STAFF", "INSTRUCTOR"])("lets in a %s who signed in with GitHub", async (role) => {
  me([role]);
  const answer = await pick();
  expect([answer.status, answer.headers.get("set-cookie")]).toEqual([303, "theirs=1"]);
});

it("asks again for every pick", async () => {
  me(["STAFF"]);
  expect((await pick()).status).toBe(303);
  session.mockResolvedValue(null);
  expect((await pick()).status).toBe(403);
  expect(signIn).toHaveBeenCalledTimes(1);
});

it("writes down who picked whom, and gives nothing without that", async () => {
  me(["STAFF"]);
  expect((await pick()).status).toBe(303);
  expect(writeAudit).toHaveBeenCalledExactlyOnceWith(expect.anything(), { actorId: "me", action: "user.sample_picked", targetType: "user", targetId: "me", metadata: { sample: "carlos.benitez@example.com" } });
  writeAudit.mockRejectedValue(new Error("made-up"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const answer = await pick();
  expect([answer.status, answer.headers.get("set-cookie")]).toEqual([503, null]);
  // Someone who isn't one of the made-up people was never picked.
  writeAudit.mockClear();
  signIn.mockResolvedValue(null);
  expect((await pick()).status).toBe(422);
  expect(writeAudit).not.toHaveBeenCalled();
});

it.each<[string, () => unknown]>([
  ["an EPL partner", () => me(["EPL_PARTNER"], { githubLogin: null })],
  ["a mentor who only used an email link", () => me(["MENTOR"], { githubLogin: null })],
  ["a dropped fellow", () => me(["FELLOW"], { dropped: true })],
  ["nobody signed in", () => session.mockResolvedValue(null)],
])("keeps out %s", async (_who, signedIn) => {
  signedIn();
  const answer = await pick();
  expect([answer.status, await answer.text()]).toEqual([403, "Only people who signed in to staging with GitHub can do this."]);
  expect(signIn).not.toHaveBeenCalled();
});

it("isn't there on production, for staff either", async () => {
  settings.mockResolvedValue({ ...STAGING, WORKER_NAME: "ctp-platform" });
  me(["STAFF"]);
  expect((await pick()).status).toBe(404);
  expect(signIn).not.toHaveBeenCalled();
});

it("doesn't take it from another site", async () => {
  me(["STAFF"]);
  expect((await pick("https://example.org")).status).toBe(403);
  expect(signIn).not.toHaveBeenCalled();
});
