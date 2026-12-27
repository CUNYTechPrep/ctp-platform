import { describe, expect, it } from "vitest";

import { looksLike, withoutText } from "./private";

describe("what a text that was left out looks like", () => {
  it.each([
    ["No account for ana.ruiz+1@example.com here", "email"],
    ["see https://example.org/x", "link"],
    ["/invite?link=abc", "link"],
    ["postgresql://user:hunter2@localhost/ctp", "link"],
    ["the key sk-abc123def456ghi789jkl", "key"],
    ["one\ntwo", "long text"],
    ["a b ".repeat(40), "long text"],
    ["Ana", "other text"],
    [{ name: "Ana" }, "not a text"],
  ])("%s", (text, kind) => expect(looksLike(text)).toBe(kind));
});

describe("an error without its text", () => {
  it("keeps its kind and its code, also of what caused it, and nothing else that hangs on it", () => {
    const thrown = Object.assign(new SyntaxError('Unexpected token, "Ana wrote this"', { cause: Object.assign(new Error("Key (email)=(ana@example.com) already exists."), { code: "23505" }) }), { code: "P2002", meta: { target: "ana" } });
    expect(withoutText(thrown)).toEqual({ kind: "SyntaxError", code: "P2002", stack: "", cause: "Error 23505", found: "email" });
  });

  it("keeps the lines of the stack that are in our own bundle, without the folder", () => {
    const thrown = new Error("no");
    thrown.stack = [
      "Error: Ana wrote this",
      "    at my heart (it.js:1:2)",
      "    at Ana Ruiz (_next/static/page-a7h_bX7N.js:1:58)",
      "at home:1:2",
      "    at t (file:///home/ana/dist/server/_next/static/page-a7h_bX7N.js:1:58)",
      "    at async Object.n [as handlerFn] (_next/static/framework~index-k3.js:7:9)",
      "    at null.<anonymous> (async index.js:3:4)",
      "    at ssr/index.js:5:6",
      "    at node:internal/process:1:2",
      "    at fetch (https://ana.example.com/_next/static/x.js:1:1)",
    ].join("\n");
    expect(withoutText(thrown).stack.split("\n")).toEqual([
      "    at t (_next/static/page-a7h_bX7N.js:1:58)",
      "    at async Object.n [as handlerFn] (_next/static/framework~index-k3.js:7:9)",
      "    at null.<anonymous> (index.js:3:4)",
      "    at a function (ssr/index.js:5:6)",
    ]);
  });

  it("doesn't keep an older text that's still in the stack", () => {
    const thrown = new Error("Ana wrote this\n    at the end of the day:1:2");
    void thrown.stack;
    thrown.message = "something else";
    expect(JSON.stringify(withoutText(thrown))).not.toMatch(/Ana|day/);
  });

  it("says the common mistakes in code, without a name in them", () => {
    expect(withoutText(new TypeError("Cannot read properties of undefined (reading 'Ana')")).says).toBe("Cannot read properties of undefined");
    expect(withoutText(new TypeError("people.map is not a function")).says).toBe("is not a function");
  });

  it("doesn't take a name of someone for a kind or a code", () => {
    expect(withoutText(Object.assign(new Error("x"), { name: "Ana", code: "ANA" }))).toEqual({ kind: "Error", stack: "", found: null });
  });

  it("takes what isn't an error", () => {
    expect(withoutText("ana@example.com")).toEqual({ kind: "not an error", stack: "", found: "email" });
    expect(withoutText({ email: "ana@example.com" })).toEqual({ kind: "not an error", stack: "", found: null });
  });
});
