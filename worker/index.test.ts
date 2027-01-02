import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KEPT_AS } from "@/lib/staging/samples";

const inside = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("vinext/server/fetch-handler", () => ({ default: { fetch: inside.fetch } }));
vi.stubGlobal("__APP_ROUTES__", { pages: ["/people/[id]"], handlers: [] });
vi.stubGlobal("__APP_VERSION__", "abc1234");
const written = vi.spyOn(console, "error").mockImplementation(() => {});

const { default: worker } = await import("./index");
const ask = (env: object, context: object = {}) => (worker.fetch as unknown as (...args: unknown[]) => Promise<Response>)(new Request("https://platform.example/people/ana-ruiz?q=ana"), env, context);
const TYPED = "Ana wrote this, and her number is 718 555 1234";

beforeEach(() => {
  written.mockClear();
  inside.fetch.mockReset();
});

afterEach(() => expect(JSON.stringify(written.mock.calls)).not.toMatch(/Ana|ana|718/));

describe("a request that throws", () => {
  // First, because the deployed one keeps the console for the rest of the file.
  it("shows the error as it is on your own computer", async () => {
    inside.fetch.mockRejectedValue(new Error(TYPED));
    await expect(ask({})).rejects.toThrow(TYPED);
  });

  it("gets a plain 500 on a deployed Worker, and a log without the text or the address", async () => {
    inside.fetch.mockRejectedValue(new Error(TYPED));
    const writeDataPoint = vi.fn();
    const response = await ask({ VINEXT_QUIET: "1", USAGE: { writeDataPoint } });
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Something went wrong. Try again in a moment.");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin");
    expect(written.mock.calls).toEqual([[expect.objectContaining({ problem: "app.request.crashed", version: "abc1234", route: "/people/[id]", method: "GET", error: "Error" })]]);
    expect(writeDataPoint).toHaveBeenCalledWith(expect.objectContaining({ blobs: ["/people/[id]", "page", "GET", "failed"] }));
  });

  it("logs work after the answer the same way, and keeps the rest of the context", async () => {
    const waiting: Promise<unknown>[] = [];
    class Context {
      #props = "ours";
      get props() { return this.#props; }
      waitUntil(work: Promise<unknown>) { waiting.push(work); }
    }
    inside.fetch.mockImplementation(async (_request, _env, context: Context) => {
      context.waitUntil(Promise.reject(new Error(TYPED)));
      return new Response(context.props);
    });
    expect(await (await ask({ VINEXT_QUIET: "1" }, new Context())).text()).toBe("ours");
    await expect(Promise.all(waiting)).resolves.toBeDefined();
    expect(written.mock.calls).toEqual([[expect.objectContaining({ problem: "app.background.crashed", error: "Error" })]]);
  });
});

describe("an answer that's sent in parts", () => {
  const parts = (last: () => void) => {
    let at = 0;
    return new ReadableStream({ pull(controller) { if (at++ === 0) controller.enqueue(new TextEncoder().encode("hello")); else { last(); controller.close(); } } });
  };

  it("is the same answer", async () => {
    inside.fetch.mockResolvedValue(new Response(parts(() => {}), { status: 201, headers: { "x-ours": "1" } }));
    const response = await ask({ VINEXT_QUIET: "1" });
    expect([response.status, response.headers.get("x-ours"), await response.text()]).toEqual([201, "1", "hello"]);
    expect(written).not.toHaveBeenCalled();
  });

  it("doesn't take its error along when it stops halfway", async () => {
    inside.fetch.mockResolvedValue(new Response(parts(() => { throw new Error(TYPED); })));
    await expect((await ask({ VINEXT_QUIET: "1" })).text()).rejects.toThrow("An answer stopped halfway.");
    expect(written.mock.calls).toEqual([[expect.objectContaining({ problem: "app.answer.stopped", method: "GET", error: "Error" })]]);
  });

  it("stops the work when the browser leaves", async () => {
    const cancel = vi.fn();
    inside.fetch.mockResolvedValue(new Response(new ReadableStream({ cancel })));
    await (await ask({ VINEXT_QUIET: "1" })).body!.cancel();
    expect(cancel).toHaveBeenCalled();
  });
});

describe("how long a page took in the browser", () => {
  const counted = () => ({ USAGE: { writeDataPoint: vi.fn() }, PAGE_SPEED_LIMIT: { limit: async () => ({ success: true }) } });

  it("starts with the page's pattern in a header", async () => {
    inside.fetch.mockImplementation(async () => new Response("<p>Hi</p>", { headers: { "content-type": "text/html" } }));
    expect((await ask(counted())).headers.get("server-timing")).toBe('page;desc="/people/[id]"');
    expect((await ask({})).headers.has("server-timing")).toBe(false);
  });

  it("is counted without the app, and not as something that someone did", async () => {
    const env = counted();
    const request = new Request("https://platform.example/api/page-speed", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify({ page: "/people/[id]", firstContent: 640 }) });
    const response = await (worker.fetch as unknown as (...args: unknown[]) => Promise<Response>)(request, env, {});
    expect([response.status, response.headers.get("referrer-policy")]).toEqual([204, "strict-origin"]);
    expect(inside.fetch).not.toHaveBeenCalled();
    expect(env.USAGE.writeDataPoint.mock.calls).toEqual([[expect.objectContaining({ blobs: ["/people/[id]", "browser", "firstContent", ""] })]]);
  });
});

describe("a made-up person on staging", () => {
  const STAGING = { VINEXT_QUIET: "1", WORKER_NAME: "ctp-platform-staging", SAMPLE_PEOPLE: "1", BETTER_AUTH_URL: "https://ctp-platform-staging.example.workers.dev" };
  const whose = () => (globalThis as { [KEPT_AS]?: { getStore(): boolean | undefined } })[KEPT_AS]?.getStore();
  const seen = async (env: object) => {
    // Both while it's made, and later, when the rest of the page is read.
    inside.fetch.mockImplementation(async (request: Request) => new Response(new ReadableStream({ start() {}, pull(to) { to.enqueue(new TextEncoder().encode(`${whose()} ${request.headers.get("cookie")}`)); to.close(); } }, { highWaterMark: 0 }), { headers: { "x-whose": String(whose()) } }));
    const request = new Request("https://ctp-platform-staging.example.workers.dev/admin", { headers: { cookie: "__Secure-better-auth.session_token=mine; __Secure-ctp-sample.session_token=theirs" } });
    const response = await (worker.fetch as unknown as (...args: unknown[]) => Promise<Response>)(request, env, {});
    return [response.headers.get("x-whose"), await response.text()];
  };

  it("is one until the whole page is sent, and nobody is outside a request", async () => {
    expect(await seen(STAGING)).toEqual(["true", "true __Secure-better-auth.session_token=theirs"]);
    expect(whose()).toBeUndefined();
  });

  it("is nobody on production", async () => {
    expect((await seen({ ...STAGING, WORKER_NAME: "ctp-platform" }))[1]).toContain("false __Secure-better-auth.session_token=mine");
  });
});
