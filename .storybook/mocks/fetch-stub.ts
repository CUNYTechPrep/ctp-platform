import { fn } from "storybook/test";

// Test helper: replaces window.fetch with a spy while a story runs. Stories call
// `install` from their `beforeEach` (the stub is removed afterwards), and a play
// function can change the answer with `spy.mockImplementation(...)` before it acts.
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function createFetchStub(respond: () => Response) {
  const spy = fn(async (_input: RequestInfo | URL, _init?: RequestInit) => respond());
  function install() {
    spy.mockClear();
    spy.mockImplementation(async () => respond());
    const original = globalThis.fetch;
    globalThis.fetch = spy as unknown as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  }
  return { spy, install };
}
