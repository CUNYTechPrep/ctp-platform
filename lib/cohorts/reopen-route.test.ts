// What the routes do about keys for partners' projects after a cohort gets a later last day, and after someone leaves staff.

import { beforeEach, expect, it, vi } from "vitest";

import { POST as cohorts } from "@/app/api/admin/cohorts/route";
import { POST as takeOff } from "@/app/api/admin/people/take-off-staff/route";

const { calls, saved } = vi.hoisted(() => ({ calls: [] as string[], saved: { now: true } }));
vi.mock("@/lib/admin/staff-request", () => ({ withPermission: (_: Request, __: unknown, answer: (context: object) => unknown) => answer({ db: {}, actorId: "me" }) }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("@/lib/cohorts/service", () => ({ saveCohort: async () => ({ ok: true }) }));
vi.mock("@/lib/cohorts/close", () => ({ resumeAfterReopening: async () => (calls.push("resume"), { keys: 1, stillPaused: 0 }) }));
vi.mock("@/lib/ai/router-answer", () => ({ forgetRouter: () => {} }));
vi.mock("@/lib/ai/end-partner-keys", () => ({ endPartnerKeys: async () => void calls.push("end") }));
vi.mock("@/lib/admin/take-off-staff", async (original) => ({ ...(await original<object>()), takeOffStaff: async () => ({ ok: true, saved: saved.now }) }));

const send = (route: (request: Request) => Promise<Response>, body: object) => route(new Request("https://platform.example/api", { method: "POST", body: JSON.stringify(body) }));
beforeEach(() => void calls.splice(0));

it("looks at the partners' keys once the others work again", async () => {
  expect((await send(cohorts, { id: "c1", name: "Cohort 12", fallStartsOn: null, fallEndsOn: null, springStartsOn: "2027-01-25", springEndsOn: "2027-05-15" })).status).toBe(200);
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
