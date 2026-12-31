// The practice router, over HTTP like the platform uses it.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PRACTICE_KEY } from "./practice-keys.mjs";
import { boardMessages, readAnswer, REPLY as BRAINSTORM } from "../../lib/brainstorm/ask";
import { startPracticeRouter } from "./stand-in-router.mjs";

let [router, folder, file] = [];
const start = async () => void (router = await startPracticeRouter({ port: 0, file }));
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "ctp-practice-"));
  file = join(folder, "router.json");
  await start();
});
afterAll(async () => {
  await router.close();
  rmSync(folder, { recursive: true, force: true });
});

const call = async (method, path, body, key = "practice") => {
  const response = await fetch(`http://127.0.0.1:${router.port}${path}`, { method, headers: { authorization: `Bearer ${key}` }, ...(body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
  const text = await response.text();
  return { status: response.status, text, json: response.headers.get("content-type") === "application/json" ? JSON.parse(text) : null };
};
const make = async (more = {}) => (await call("POST", "/admin/keys", { name: "mine", scopes: ["generate", "summarize"], ...more })).json;
const ask = (key, model = "generate", more = {}) => call("POST", "/v1/chat/completions", { model, messages: [{ role: "user", content: "Hello there" }], ...more }, key);
const inList = async (id) => (await call("GET", "/admin/keys")).json.keys.find((key) => key.id === id);
const state = (id, to) => call("POST", `/admin/keys/${id}/state`, { state: to });

describe("a key it makes", () => {
  it("says that it isn't real, is shown once, and gets a sample answer", async () => {
    const { id, key } = await make();
    expect(key.startsWith(PRACTICE_KEY)).toBe(true);
    // What the platform takes as a key (lib/ai/create-router-key.ts).
    expect(key).toMatch(/^sk-[\w-]{8,200}$/);
    expect((await call("GET", "/admin/keys")).text).not.toContain(key);
    const answer = await ask(key);
    expect(answer.json.choices[0].message.content).toContain("sample answer");
    expect((await call("GET", "/v1/models", null, key)).json.data.map((model) => model.id)).toEqual(["generate", "summarize"]);
    const { budgets } = await inList(id);
    expect(budgets.generate.used).toBeGreaterThan(0);
    const usage = (await call("GET", "/admin/usage?days=30&by=key,model&limit=5000")).json.rows.filter((row) => row.key_id === id);
    expect(usage).toEqual([expect.objectContaining({ key: "mine", model: "generate", requests: 1 })]);
    expect((await call("GET", `/admin/usage?days=30&by=day&key=${id}`)).json.rows).toEqual([expect.objectContaining({ requests: 1 })]);
  });

  it("answers in parts, and for Claude Code in Anthropic's format", async () => {
    const [{ key }, { key: code }] = [await make(), await make({ scopes: ["code"] })];
    expect((await ask(key, "generate", { stream: true })).text).toMatch(/^data: \{.*sample answer[\s\S]*data: \[DONE\]\n\n$/);
    const message = { model: "claude-anything", max_tokens: 10, messages: [{ role: "user", content: "Hello" }] };
    expect((await call("POST", "/v1/messages?beta=true", message, code)).json).toMatchObject({ type: "message", stop_reason: "end_turn" });
    expect((await call("POST", "/v1/messages", { ...message, stream: true }, code)).text).toContain("event: message_stop");
    expect((await call("POST", "/v1/messages", message, key)).status).toBe(403);
    expect((await ask(code, "code")).status).toBe(403);
  });

  it("stops when it's paused, off, over, unknown, at a limit, or for another model", async () => {
    const { id, key } = await make();
    expect((await ask(key, "image")).status).toBe(403);
    await state(id, "paused");
    expect((await ask(key)).status).toBe(401);
    await state(id, "active");
    expect((await ask(key)).status).toBe(200);
    await call("PUT", `/admin/keys/${id}/limits`, { limits: { summarize: 0 } });
    expect((await ask(key, "summarize")).status).toBe(429);
    expect((await ask(key)).status).toBe(200);
    await state(id, "off");
    expect((await ask(key)).status).toBe(401);
    expect((await state(id, "active")).status).toBe(409);
    expect((await ask(`${PRACTICE_KEY}made-up`)).status).toBe(401);
    expect((await ask((await make({ expires: new Date(Date.now() - 1000).toISOString() })).key)).status).toBe(401);
  });
});

describe("the practice router", () => {
  it("remembers its keys and limits, and only keeps what's made up", async () => {
    const { id, key } = await make();
    await call("PUT", "/admin/limits", { limits: { summarize: 5 } });
    await call("PUT", "/admin/backends", { backends: { "anthropic:ctp": { limit: 123 } } });
    await router.close();
    await start();
    expect((await ask(key)).status).toBe(200);
    expect((await inList(id)).budgets.summarize.limit).toBe(5);
    expect((await call("GET", "/admin/backends")).json.backends.find((one) => one.id === "anthropic:ctp").limit).toBe(123);
    // Not what anyone asked it.
    expect(readFileSync(file, "utf8")).not.toContain("Hello there");
  });

  it("goes on when it can't save its file, and says so", async () => {
    // Something else is where it writes first.
    mkdirSync(`${file}.new`);
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { id, key } = await make({ scopes: ["embed"] });
      expect(key.startsWith(PRACTICE_KEY)).toBe(true);
      await vi.waitFor(() => expect(said).toHaveBeenCalledWith(expect.stringMatching(/couldn't save the last change in .*router\.json .*then it's gone\.$/)));
      expect(said.mock.calls.join()).not.toContain(key);
      expect((await ask(key, "embed")).status).toBe(200);
      expect(await inList(id)).toBeDefined();
      expect(readFileSync(file, "utf8")).not.toContain(id);
      rmSync(`${file}.new`, { recursive: true });
      // The next one saves all of it.
      const next = await make({ scopes: ["embed"] });
      await vi.waitFor(() => expect(readFileSync(file, "utf8")).toContain(next.id));
      expect(readFileSync(file, "utf8")).toContain(id);
    } finally {
      said.mockRestore();
      rmSync(`${file}.new`, { recursive: true, force: true });
    }
  });

  it("still answers the homework help, with the platform's own word as its key", async () => {
    const format = { type: "json_schema", json_schema: { name: "hint", schema: {} } };
    const answer = await call("POST", "/v1/chat/completions", { model: "stand-in", messages: [{ role: "system", content: "x" }], response_format: format });
    expect(JSON.parse(answer.json.choices[0].message.content).hint).toContain("made-up hint");
  });

  it("answers a brainstorm with something the platform can use", async () => {
    const question = { project: "A map", northStar: "", idea: "Search by campus", cards: [], others: [], weeks: [5], waiting: [] };
    const answer = await call("POST", "/v1/chat/completions", { model: "stand-in", messages: boardMessages(question).map(({ role, content }) => ({ role, content })), response_format: { type: "json_schema", json_schema: BRAINSTORM } });
    expect(readAnswer(JSON.parse(answer.json.choices[0].message.content), question)).toMatchObject([{ kind: "card", title: "Search by campus", size: "small", blockedBy: [] }, { kind: "question", card: null }]);
  });

  it("goes on after something it can't read, and takes a free port when its own is taken", async () => {
    expect((await call("POST", "/admin/keys", "{")).status).toBe(400);
    expect((await call("GET", "/admin/keys")).status).toBe(200);
    const other = await startPracticeRouter({ port: router.port });
    expect(other.port).not.toBe(router.port);
    await other.close();
  });

  it("only answers as this computer", async () => {
    const as = (host) => new Promise((resolve, reject) => httpRequest({ host: "127.0.0.1", port: router.port, path: "/admin/keys", headers: { host, authorization: "Bearer practice" } }, (response) => (response.resume(), resolve(response.statusCode))).on("error", reject).end());
    expect(await as("evil.example")).toBe(403);
    expect(await as(`localhost:${router.port}`)).toBe(200);
    // What a web page can send without asking.
    for (const path of ["/admin/keys", "/admin/limits", "/admin/backends", "/admin/usage"]) expect((await fetch(`http://127.0.0.1:${router.port}${path}`)).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${router.port}/admin/keys/00000001/state`, { method: "POST", body: '{"state":"off"}' })).status).toBe(401);
  });
});

it("isn't in what gets deployed", () => {
  // Nothing of the app reaches into scripts/homework, and the build only follows imports.
  const found = spawnSync("git", ["grep", "-lE", "stand-in-router|practice-keys|local/practice|sk-PRACTICE", "--", "app", "components", "lib", "worker", "vite.config.ts", "wrangler.jsonc"], { encoding: "utf8" });
  expect(found.stdout).toBe("");
  expect(found.status).toBe(1);
});
