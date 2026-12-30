// Which changes need a note. The routes say so, whatever the page sent. What they do with it is in audit-note-db.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as badges } from "@/app/api/admin/badges/route";
import { POST as drop } from "@/app/api/admin/cohorts/drop/route";
import { POST as track } from "@/app/api/admin/cohorts/track/route";
import { PUT as partnerBackends } from "@/app/api/admin/partner-backends/route";
import { POST as resetApp } from "@/app/api/admin/people/authenticator/route";
import { POST as remove } from "@/app/api/admin/people/remove/route";
import { POST as roles } from "@/app/api/admin/people/roles/route";
import { POST as staffAccess } from "@/app/api/admin/people/staff-access/route";
import { POST as takeOff } from "@/app/api/admin/people/take-off-staff/route";
import { PUT as backends } from "@/app/api/admin/router-backends/route";
import { PUT as keyLimits } from "@/app/api/admin/router-keys/limits/route";
import { PUT as promptLimit } from "@/app/api/admin/router-keys/prompt-limit/route";
import { POST as keyState } from "@/app/api/admin/router-keys/state/route";
import { PUT as limits } from "@/app/api/admin/router-limits/route";
import { PUT as voices } from "@/app/api/admin/router-voices/route";

import { PUT as staffFailover } from "@/app/api/admin/staff-failover/route";
import { NOTE_NEEDED } from "./audit-note";

const { did } = vi.hoisted(() => ({ did: vi.fn() }));
type Answer = (context: object) => unknown;
vi.mock("@/lib/admin/staff-request", () => ({ withPermission: (_: Request, __: unknown, answer: Answer) => answer({ db: {}, actorId: "me", who: {} }), withManager: (_: Request, answer: Answer) => answer({ db: {}, actorId: "me", manager: {} }) }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("@/lib/avatars/runtime", () => ({ avatarStoreFromEnv: async () => null }));
vi.mock("@/lib/admin/scope", async (original) => ({ ...(await original<object>()), routerKeyRefusal: async () => null }));
vi.mock("@/lib/admin/managers", async (original) => ({ ...(await original<object>()), badgeRefusal: async () => null }));
vi.mock("@/lib/ai/router-answer", async (original) => ({ ...(await original<object>()), routerCanCheck: async () => true }));
vi.mock("@/lib/ai/classroom-router-usage", async (original) => ({ ...(await original<object>()), forgetCodeUse: () => {}, readCodeUse: async () => null }));
vi.mock("@/lib/badges/service", async (original) => ({ ...(await original<object>()), changeBadge: did }));
vi.mock("@/lib/cohorts/drop", () => ({ dropFellow: did, undoDrop: did }));
vi.mock("@/lib/cohorts/service", () => ({ setTrack: did }));
vi.mock("@/lib/admin/remove-account", async (original) => ({ ...(await original<object>()), removeAccount: did }));
vi.mock("@/lib/auth/authenticator", async (original) => ({ ...(await original<object>()), resetAuthenticator: did }));
vi.mock("@/lib/admin/roles", async (original) => ({ ...(await original<object>()), changeRoles: did }));
vi.mock("@/lib/admin/staff-service", async (original) => ({ ...(await original<object>()), changeStaffAccess: did }));
vi.mock("@/lib/admin/take-off-staff", async (original) => ({ ...(await original<object>()), takeOffStaff: did }));
vi.mock("@/lib/ai/end-partner-keys", () => ({ endPartnerKeys: async () => {} }));
vi.mock("@/lib/ai/brought-backends", async (original) => ({ ...(await original<object>()), changeByStaff: did, deleteBroughtOf: async () => {} }));
vi.mock("@/lib/ai/router-backends", async (original) => ({ ...(await original<object>()), changeBackends: did }));
vi.mock("@/lib/ai/staff-failover", async (original) => ({ ...(await original<object>()), setStaffFailover: did }));
vi.mock("@/lib/ai/router-limits", async (original) => ({ ...(await original<object>()), saveKeyLimits: did, savePromptLimit: did, saveRouterLimits: did }));
vi.mock("@/lib/ai/router-voices", async (original) => ({ ...(await original<object>()), saveRouterVoices: did }));
vi.mock("@/lib/ai/stop-router-key", async (original) => ({ ...(await original<object>()), setKeyState: did }));

type Route = (request: Request) => Promise<Response>;
const send = async (route: Route, body: object, address = "") => {
  const response = await route(new Request(`https://platform.example/api${address}`, { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, message: ((await response.json()) as { message?: string }).message };
};

const none = { staffRoles: [], extraPermissions: [] };
const needed: [string, Route, object][] = [
  ["dropping a fellow", drop, { cohortId: "c", userId: "u", drop: true }],
  ["removing an account", remove, { userId: "u" }],
  ["resetting an authenticator app", resetApp, { userId: "u" }],
  ["moving a level up", badges, { userId: "u", change: { kind: "LEVEL", from: 1, to: 2 } }],
  ["moving a level down", badges, { userId: "u", change: { kind: "LEVEL", from: 3, to: 2 } }],
  ["turning off a key for good", keyState, { routerId: "0000000a", state: "off" }],
  ["the limits for every key", limits, { limits: { code: 5 } }],
  ["the voices of apps", voices, { list: null, seen: { voices: [{ name: "calm", id: "made0up0calm00000000" }], default: "calm" } }],
  ["the limits of one key", keyLimits, { routerId: "0000000a", limits: { code: 5 } }],
  ["the prompt limit of one key", promptLimit, { routerId: "0000000a", tokens: 90_000 }],
  ["the limit of a model backend", backends, { backend: "anthropic:main", set: { limit: 5 } }],
  ["letting a staff member's backend go on with CTP's", staffFailover, { backend: "anthropic:own", seen: "STAFF u", set: { failover: "anthropic:main", failoverMax: 50 } }],
  ["stopping that", staffFailover, { backend: "anthropic:own", seen: "STAFF u", set: null }],
  ["turning off a partner's backend", partnerBackends, { do: "state", short: "acme", on: false }],
  ["taking a model of a partner away", partnerBackends, { do: "remove_model", short: "acme", model: "sample-small" }],
  ["the limits of a partner's backend", partnerBackends, { do: "limits", short: "acme", all: 5, key: null }],
  ["deleting a partner's backend", partnerBackends, { do: "delete", short: "acme" }],
  ["making someone staff", roles, { userId: "u", from: ["MENTOR"], to: ["MENTOR", "STAFF"] }],
  ["staff roles", staffAccess, { userId: "u", from: none, to: { ...none, staffRoles: ["WEB_DEV"] } }],
  ["taking someone off staff", takeOff, { userId: "u", from: ["STAFF"], to: ["MENTOR"], seen: "abc" }],
];
const optional: [string, Route, object, string?][] = [
  ["undoing a drop", drop, { cohortId: "c", userId: "u", drop: false }],
  ["a role badge", badges, { userId: "u", change: { kind: "TPM", give: true } }],
  ["pausing a key", keyState, { routerId: "0000000a", state: "paused" }],
  ["a track", track, { cohortId: "c", term: "FALL", userIds: ["u"], from: "WEB_DEV", to: null }],
  ["another role", roles, { userId: "u", from: ["MENTOR"], to: ["ALUMNI"] }],
  ["the name of a model backend", backends, { backend: "anthropic:main", set: { name: "Main" } }],
  ["approving the address of a partner's backend", partnerBackends, { do: "approve", short: "acme", host: "llm.example.com", setup: "a1" }],
  ["turning on a partner's backend", partnerBackends, { do: "state", short: "acme", on: true }],
  ["asking what someone loses", takeOff, { userId: "u", from: ["STAFF"], to: ["MENTOR"], seen: null }],
  ["asking what a limit would do", limits, { limits: { code: 5 } }, "?check=1"],
  ["asking what the limit of one key would do", keyLimits, { routerId: "0000000a", limits: { code: 5 } }, "?check=1"],
  ["asking what going on with CTP's would do", staffFailover, { backend: "anthropic:own", seen: "STAFF u", set: null }, "?check=1"],
  ["asking what the limit of a backend would do", backends, { backend: "anthropic:main", set: { limit: 5 } }, "?check=1"],
];

beforeEach(() => did.mockReset().mockResolvedValue({ ok: true }));
const got = () => { const last = did.mock.calls.at(-1)!.find((each: unknown) => typeof each === "object" && each !== null && "actorId" in each) as { note?: string; change?: { note?: string }; asked?: { note?: string } }; return last.note ?? last.change?.note ?? last.asked?.note; };

describe("the note", () => {
  it.each(needed)("is needed for %s", async (_, route, body) => {
    for (const note of [undefined, "", " . "]) expect(await send(route, { ...body, note })).toEqual({ status: 422, message: NOTE_NEEDED });
    expect(did).not.toHaveBeenCalled();
    expect((await send(route, { ...body, note: " Asked us to " })).status).toBe(200);
    expect(got()).toBe("Asked us to");
    expect((await send(route, { ...body, note: "x".repeat(301) })).status).toBe(422);
    expect(did).toHaveBeenCalledTimes(1);
  });

  it.each(optional)("can be left out for %s", async (_, route, body, address) => {
    expect((await send(route, body, address)).status).toBe(200);
    expect(got()).toBeUndefined();
    expect((await send(route, { ...body, note: "ok" }, address)).status).toBe(200);
    expect(got()).toBe("ok");
  });
});
