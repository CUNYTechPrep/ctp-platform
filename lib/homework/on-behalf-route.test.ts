// Every request that asks Claude tells the router whose it is: whoever is signed in. That's the fellow,
// and for a TA who tries the interviewer it's the TA. The router's answer is made up, and so is the work.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { POST as chat } from "@/app/api/homework/items/[id]/chat/route";
import { POST as drawing } from "@/app/api/homework/items/[id]/drawing/route";
import { POST as hints } from "@/app/api/homework/items/[id]/hints/route";
import { POST as log } from "@/app/api/homework/items/[id]/log/route";

import type { AskRouter } from "../ai/classroom-router";

const ME = "cm5fellow0001";
/** What each piece of work does with the router it gets. Its own tests cover the rest. */
const asks = vi.hoisted(() => async (router: unknown) => {
  await (router as AskRouter | null)?.({ messages: [{ role: "user", content: "Some work" }], reply: { name: "x", schema: {} } });
  return { result: "missing" as const };
});

vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({ CLASSROOM_ROUTER_URL: "https://router.example/v1", CLASSROOM_ROUTER_KEY: "k", CLASSROOM_ROUTER_MODEL: "haiku" }) }));
vi.mock("@/lib/homework/fellow-request", () => {
  const signedIn = { db: {}, userId: "cm5fellow0001", place: {}, looking: false };
  return {
    nothingHere: () => new Response(null, { status: 404 }),
    withFellow: (_request: Request, use: (fellow: object) => Promise<Response>) => use(signedIn),
    withTalker: (_request: Request, _id: string, use: (talker: object) => Promise<Response>) => use(signedIn),
  };
});
vi.mock("@/lib/homework/interviewer", async (original) => ({ ...(await original<object>()), talk: (_db: object, _who: object, _say: object, router: unknown) => asks(router) }));
vi.mock("@/lib/homework/hints", async (original) => ({ ...(await original<object>()), nextHint: async (_db: object, { router }: { router: unknown }) => (await asks(router), null) }));
vi.mock("@/lib/homework/read-log", async (original) => ({ ...(await original<object>()), readLog: (_db: object, _who: object, _log: string, router: unknown) => asks(router) }));
vi.mock("@/lib/homework/describe-drawing", async (original) => ({ ...(await original<object>()), describeDrawing: (_db: object, _who: object, _asked: object, router: unknown) => asks(router) }));

const router = vi.fn<typeof fetch>(async () => Response.json({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] }));
beforeEach(() => void vi.stubGlobal("fetch", router));
afterEach(() => {
  vi.unstubAllGlobals();
  router.mockClear();
});

it.each([
  ["a hint", hints, { toClaude: true }],
  ["the interviewer", chat, { toClaude: true, action: "message", text: "Hello", kept: [] }],
  ["feedback", chat, { toClaude: true, action: "done", next: "feedback", tests: null, kept: [] }],
  ["an agent log", log, { log: "You: please fix it. Agent: done. ".repeat(40) }],
  ["a drawing", drawing, { text: "A table for pets", diagram: { nodes: [], edges: [] }, earlier: [] }],
])("%s is on behalf of whoever is signed in", async (_name, post, body) => {
  await post(new Request("https://platform.example/x", { method: "POST", body: JSON.stringify({ openedBy: ME, ...body }) }), { params: Promise.resolve({ id: "item" }) });
  expect(router).toHaveBeenCalledTimes(1);
  const [url, init] = router.mock.calls[0]!;
  expect(url).toBe("https://router.example/v1/chat/completions");
  expect(new Headers(init!.headers).get("x-on-behalf-of")).toBe(ME);
  expect(String(init!.body)).not.toContain(ME);
});
