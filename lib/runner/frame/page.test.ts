import { describe, expect, it } from "vitest";

import { framePolicy, frameResponse } from "./page";

const origin = "https://platform.example";
const rule = (name: string) => framePolicy(origin).split("; ").find((part) => part.startsWith(`${name} `));

describe("the locked frame", () => {
  it("has an origin of its own and can only load the runner's files", () => {
    expect(rule("sandbox")).toBe("sandbox allow-scripts");
    expect(rule("default-src")).toBe("default-src 'none'");
    expect(rule("connect-src")).toBe(`connect-src ${origin}/_next/static/runner/`);
    expect(rule("worker-src")).toBe("worker-src blob: data:");
    expect(rule("script-src")).not.toContain(`${origin}/ `);
  });

  it("can only be shown by the platform", () => {
    expect(rule("frame-ancestors")).toBe(`frame-ancestors ${origin}`);
  });

  it("sends the rules with the page and points at the built files", async () => {
    const response = frameResponse(origin, { runnerBase: "/_next/static/runner/abc/", pyodideBase: "/_next/static/runner/pyodide-1/" });
    expect(response.headers.get("content-security-policy")).toBe(framePolicy(origin));
    expect(await response.text()).toContain(`src="${origin}/_next/static/runner/abc/frame.js"`);
  });
});
