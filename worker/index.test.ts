import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
