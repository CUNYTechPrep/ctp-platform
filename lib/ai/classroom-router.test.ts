import { afterEach, describe, expect, it, vi } from "vitest";

import { getRouter, makeAsk, MAX_REPLY_TOKENS } from "./classroom-router";

const request = { messages: [{ role: "system" as const, content: "Be short." }, { role: "user" as const, content: "Hello" }], reply: { name: "hint", schema: { type: "object" } } };
const completion = (content: unknown, finish_reason = "stop") => Response.json({ choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 40, completion_tokens: 9 } });

function ask(...answers: (Response | Error)[]) {
  const fetcher = vi.fn<typeof fetch>(async () => {
    const next = answers.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  const wait = vi.fn(async () => {});
  return { fetcher, wait, asked: makeAsk({ url: "https://router.example/v1/chat/completions", key: "k", model: "haiku" }, { fetcher, wait })(request) };
}

describe("the classroom router", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends the model, a cap, low thinking and the shape it wants back", async () => {
    const { fetcher, asked } = ask(completion('{"text":"Hi"}'));
    expect(await asked).toEqual({ ok: true, json: { text: "Hi" }, tokensIn: 40, tokensOut: 9 });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://router.example/v1/chat/completions");
    expect(init!.headers).toMatchObject({ authorization: "Bearer k" });
    expect(JSON.parse(init!.body as string)).toEqual({
      model: "haiku",
      // The shape is in words too, for a router that can't pass response_format on to Claude.
      messages: [{ role: "system", content: 'Be short.\n\nAnswer with one JSON object in this shape, and nothing around it:\n{"type":"object"}' }, request.messages[1]],
      max_tokens: MAX_REPLY_TOKENS,
      reasoning_effort: "low",
      response_format: { type: "json_schema", json_schema: { name: "hint", strict: true, schema: { type: "object" } } },
    });
  });

  it("reads JSON that came in a code block", async () => {
    expect(await ask(completion('```json\n{"text":"Hi"}\n```')).asked).toMatchObject({ ok: true, json: { text: "Hi" } });
  });

  it("tries once more when the router is busy, and not after that", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const busy = () => new Response("slow down", { status: 429 });
    const once = ask(busy(), completion("{}"));
    expect(await once.asked).toMatchObject({ ok: true });
    expect(once.wait).toHaveBeenCalledTimes(1);
    const twice = ask(busy(), new Response("", { status: 503 }));
    expect(await twice.asked).toMatchObject({ ok: false, reason: "unavailable" });
    expect(twice.fetcher).toHaveBeenCalledTimes(2);
  });

  it("doesn't try again after a timeout or a wrong key, and logs only the status", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const answer of [new Error("timeout"), new Response("a fellow's words", { status: 401 })]) {
      const { fetcher, asked } = ask(answer);
      expect(await asked).toMatchObject({ ok: false, reason: "unavailable" });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain("fellow");
  });

  it("tries again after an answer whose connection broke", async () => {
    const broken = new Response(new ReadableStream({ start: (controller) => controller.error(new Error("gone")) }), { status: 502 });
    expect(await ask(broken, completion("{}")).asked).toMatchObject({ ok: true });
  });

  it.each([
    ["cut off", completion('{"text":"Hi"}', "length")],
    ["declined", completion(null, "content_filter")],
    ["not JSON", completion("Sure! Here you go")],
    ["empty", Response.json({})],
    ["not an object at all", new Response("<html>")],
  ])("has nothing to show when the answer is %s", async (_name, answer) => expect(await ask(answer).asked).toMatchObject({ ok: false, reason: "unusable" }));

  it("is null until all three settings are there", async () => {
    const env = { CLASSROOM_ROUTER_URL: "https://router.example/v1/", CLASSROOM_ROUTER_KEY: "k", CLASSROOM_ROUTER_MODEL: "haiku" };
    expect(await getRouter(env)).toBeTypeOf("function");
    for (const name of Object.keys(env)) expect(await getRouter({ ...env, [name]: " " })).toBeNull();
  });

  it("only sends the key over https, or to this computer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const at = (url: string) => getRouter({ CLASSROOM_ROUTER_URL: url, CLASSROOM_ROUTER_KEY: "k", CLASSROOM_ROUTER_MODEL: "haiku" });
    expect(await at("http://localhost:8790/v1")).toBeTypeOf("function");
    for (const url of ["http://router.example/v1", "http://localhost.example/v1"]) expect(await at(url)).toBeNull();
    expect(log).toHaveBeenCalledTimes(2);
  });
});
