// What the routes do about keys for partners' projects after a cohort gets a later last day, after a drop, and after someone leaves staff.

import { beforeEach, expect, it, vi } from "vitest";

import { POST as cohorts } from "@/app/api/admin/cohorts/route";
import { POST as drop } from "@/app/api/admin/cohorts/drop/route";
import { POST as takeOff } from "@/app/api/admin/people/take-off-staff/route";

const { calls, saved } = vi.hoisted(() => ({ calls: [] as string[], saved: { now: true } }));
vi.mock("@/lib/admin/staff-request", () => ({ withPermission: (_: Request, __: unknown, answer: (context: object) => unknown) => answer({ db: {}, actorId: "me" }) }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("@/lib/cohorts/service", () => ({ saveCohort: async () => ({ ok: true }) }));
vi.mock("@/lib/cohorts/close", () => ({ resumeAfterReopening: async () => (calls.push("resume"), { keys: 1, stillPaused: 0 }) }));
vi.mock("@/lib/cohorts/drop", () => ({ dropFellow: async () => (calls.push("drop"), { ok: true, keys: 0, stillPaused: 0, kept: 1 }), undoDrop: async () => (calls.push("undo"), { ok: true, keys: 1, stillPaused: 0 }) }));
vi.mock("@/lib/ai/router-answer", () => ({ forgetRouter: () => {} }));
vi.mock("@/lib/ai/end-partner-keys", () => ({ endPartnerKeys: async () => void calls.push("end") }));
vi.mock("@/lib/admin/take-off-staff", async (original) => ({ ...(await original<object>()), takeOffStaff: async () => ({ ok: true, saved: saved.now }) }));

const send = (route: (request: Request) => Promise<Response>, body: object) => route(new Request("https://platform.example/api", { method: "POST", body: JSON.stringify(body) }));
beforeEach(() => void calls.splice(0));

it("looks at the partners' keys once the others work again", async () => {
  expect((await send(cohorts, { id: "c1", name: "Cohort 12", fallStartsOn: "", fallEndsOn: "", springStartsOn: "2027-01-25", springEndsOn: "2027-05-15" })).status).toBe(200);
  expect(calls).toEqual(["resume", "end"]);
});

it("looks at them when someone left staff, and not when it was only asked", async () => {
  const body = { userId: "u", from: ["STAFF", "FELLOW"], to: ["FELLOW"], note: "Asked us to", seen: "x" };
  expect((await send(takeOff, body)).status).toBe(200);
  expect(calls).toEqual(["end"]);
  saved.now = false;
  await send(takeOff, { ...body, seen: null });
  expect(calls).toEqual(["end"]);
});

it("looks at them after a drop too, because someone can keep their other keys", async () => {
  const who = { userId: "u1", cohortId: "c1", note: "They left" };
  for (const on of [true, false]) expect((await send(drop, { ...who, drop: on })).status).toBe(200);
  expect(calls).toEqual(["drop", "end", "undo", "end"]);
});
